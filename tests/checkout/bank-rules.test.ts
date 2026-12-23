import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clock, bank } from './stand-ins.mjs'

// Proof 0: Does the bank stand-in keep Stripe's rules? Cannot lie: each rule is tried on both sides, allowed and refused.

const START = 1767225600000

const payIn = (idempotencyKey: string) => ({
  amount: 1000,
  metadata: {},
  shipping: { name: 'Proof One', phone: '+48 500 000 001', address: {} },
  receiptEmail: 'one@proof.invalid',
  idempotencyKey,
})

test('the same idempotency key twice gives one payment, and a new key gives a second', async () => {
  const c = clock(START)
  const b = bank(c)
  const first = await b.createPayment(payIn('key-1'))
  const again = await b.createPayment(payIn('key-1'))
  assert.equal(first.id, 'pi_1')
  assert.equal(again.id, 'pi_1')
  assert.equal(b.peek('pi_2'), undefined)
  const second = await b.createPayment(payIn('key-2'))
  assert.equal(second.id, 'pi_2')
  assert.equal(b.peek('pi_2').status, 'requires_payment_method')
})

test('a replay answers with the first response', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('k1'))
  b.succeed('pi_1')
  const replay = await b.createPayment(payIn('k1'))
  assert.equal(replay.status, 'requires_payment_method')
  assert.equal(replay.id, 'pi_1')
  assert.equal(b.peek('pi_1').status, 'succeeded')
})

test('a key reused with another amount is refused', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('k1'))
  await assert.rejects(async () => b.createPayment({ ...payIn('k1'), amount: 999 }), (e) => e.kind === 'refused')
  assert.equal((await b.createPayment(payIn('k1'))).id, 'pi_1')
})

test('an unpaid payment can be canceled, and after that succeeding it is refused and it stays canceled', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('key-1'))
  const canceled = await b.cancelPayment('pi_1', 'cancel-1')
  assert.equal(canceled.status, 'canceled')
  await assert.rejects(async () => b.succeed('pi_1'), (e) => e.kind === 'refused')
  assert.equal(b.peek('pi_1').status, 'canceled')
})

test('a succeeded payment cannot be canceled: refused, and it stays succeeded', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('key-1'))
  b.succeed('pi_1')
  await assert.rejects(async () => b.cancelPayment('pi_1', 'cancel-1'), (e) => e.kind === 'refused')
  assert.equal(b.peek('pi_1').status, 'succeeded')
})

test('a processing payment cannot be canceled: refused, and it stays processing', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('key-1'))
  b.process('pi_1')
  await assert.rejects(async () => b.cancelPayment('pi_1', 'cancel-1'), (e) => e.kind === 'refused')
  assert.equal(b.peek('pi_1').status, 'processing')
})

test('while dark every bank method but readEvent is unavailable; after light they work again', async () => {
  const c = clock(START)
  const b = bank(c)
  await b.createPayment(payIn('key-1'))
  b.dark()
  await assert.rejects(async () => b.createPayment(payIn('key-2')), (e) => e.kind === 'unavailable')
  await assert.rejects(async () => b.readPayment('pi_1'), (e) => e.kind === 'unavailable')
  await assert.rejects(async () => b.cancelPayment('pi_1', 'cancel-1'), (e) => e.kind === 'unavailable')
  await assert.rejects(async () => b.moneyMoves('pi_1'), (e) => e.kind === 'unavailable')
  await assert.rejects(async () => b.succeededSince(0), (e) => e.kind === 'unavailable')
  await assert.rejects(async () => b.moneyMovesSince(0), (e) => e.kind === 'unavailable')
  assert.deepEqual(
    b.readEvent(b.event('payment_intent.succeeded', 'pi_1'), 'proof-signed'),
    { type: 'payment_intent.succeeded', paymentId: 'pi_1' },
  )
  b.light()
  assert.equal((await b.readPayment('pi_1')).status, 'requires_payment_method')
  assert.equal((await b.cancelPayment('pi_1', 'cancel-1')).status, 'canceled')
  assert.deepEqual(await b.moneyMoves('pi_1'), [])
  assert.deepEqual(await b.succeededSince(0), [])
  assert.deepEqual(await b.moneyMovesSince(0), [])
  assert.equal((await b.createPayment(payIn('key-2'))).id, 'pi_2')
})

test('readEvent refuses a wrong signature and returns type and paymentId for proof-signed', async () => {
  const c = clock(START)
  const b = bank(c)
  const body = b.event('payment_intent.succeeded', 'pi_1')
  await assert.rejects(async () => b.readEvent(body, 'forged'), (e) => e.kind === 'refused')
  assert.deepEqual(b.readEvent(body, 'proof-signed'), { type: 'payment_intent.succeeded', paymentId: 'pi_1' })
})
