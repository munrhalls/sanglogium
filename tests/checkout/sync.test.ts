import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne, buyerTwo, foreignPayment, START } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { syncOrder } from '@/features/checkout/commands/syncOrder'
import { releaseOrder } from '@/features/checkout/commands/releaseOrder'
import { handleStripeEvent } from '@/features/checkout/commands/handleStripeEvent'

// Proofs 10–12 (docs/features/checkout/proofs.md): sync from the bank, state only forward, the ledger.

type World = Awaited<ReturnType<typeof world>>

const LEDGER_ROWS = 'select kind, amount_grosz, stripe_id from money order by stripe_id, kind'

async function payAmp(w: World) {
  const r = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  if (!r.ok) throw new Error(`pay refused: ${r.reason}`)
  const view = await w.store.orderView(r.orderId)
  return { orderId: r.orderId, P: view?.stripePi as string }
}

async function state(w: World, orderId: string) {
  return (await w.store.orderView(orderId))?.state
}

async function freeOf(w: World, offerId: string) {
  const rows = await w.sql('select free from offers where id = ?', [offerId])
  return rows[0].free
}

const money = (w: World) => w.sql(LEDGER_ROWS, [])

// Proof 10: Does an order become paid only from the bank's read, exactly once?

test('a successful payment after interrupted attachment is linked and settled once', async () => {
  const w = await world(createStore)
  const store = { ...w.store, attachPi: async () => { throw new Error('interrupted') } }
  await assert.rejects(pay({ ...w.ports, store }, payInput(buyerOne, { 'proof-amp': 1 }, 102500)), /interrupted/)
  const payment = w.bank.peek('pi_1')
  const orderId = payment.metadata.order_id
  assert.equal((await w.store.orderView(orderId))?.stripePi, null)
  w.bank.succeed(payment.id)
  await syncOrder(w.ports, payment.id)
  await syncOrder(w.ports, payment.id)
  assert.equal((await w.store.orderView(orderId))?.stripePi, payment.id)
  assert.equal(await state(w, orderId), 'paid')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
})

test('conflicting order and payment identifiers cannot settle a held order', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  w.bank.succeed(P)
  const paid = w.bank.peek(P)
  w.bank.seed({ ...paid, id: 'pi_other' })
  await assert.rejects(syncOrder(w.ports, 'pi_other'), /payment and order disagree/)
  w.bank.seed({ ...paid, metadata: { ...paid.metadata, order_id: 'another-order' } })
  await assert.rejects(syncOrder(w.ports, P), /payment and order disagree/)
  assert.equal(await state(w, orderId), 'awaiting_payment')
  assert.deepEqual(await money(w), [])
  assert.equal(await freeOf(w, 'proof-amp'), 0)
})

test('an event that says succeeded before the bank did is answered 200 and pays nothing; after the bank succeeds it pays once, however often it repeats', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  const early = w.bank.event('payment_intent.succeeded', P)
  assert.equal(await handleStripeEvent(w.ports, early, 'proof-signed'), 200)
  assert.equal(await state(w, orderId), 'awaiting_payment')
  assert.deepEqual(await money(w), [])

  w.bank.succeed(P)
  assert.equal(await handleStripeEvent(w.ports, early, 'proof-signed'), 200)
  assert.equal(await state(w, orderId), 'paid')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])

  await syncOrder(w.ports, P)
  await syncOrder(w.ports, P)
  await syncOrder(w.ports, P)
  assert.equal(await handleStripeEvent(w.ports, early, 'proof-signed'), 200)
  assert.equal(await handleStripeEvent(w.ports, early, 'proof-signed'), 200)
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
  assert.equal(await state(w, orderId), 'paid')
})

test('markPaid with a wrong amount is refused and leaves the order unpaid; the same call with the right amount pays it', async () => {
  const w = await world(createStore)
  const { orderId } = await payAmp(w)
  await assert.rejects(w.store.markPaid(orderId, 'ch_wrong', 102499, w.clock.now()), /charge_is_not_total/)
  assert.equal(await state(w, orderId), 'awaiting_payment')
  assert.deepEqual(await money(w), [])

  assert.equal(await w.store.markPaid(orderId, 'ch_wrong', 102500, w.clock.now()), 'paid')
  assert.equal(await state(w, orderId), 'paid')
})

async function payFuse(w: World) {
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 1 }, 6499))
  if (!r.ok) throw new Error(`pay refused: ${r.reason}`)
  return { orderId: r.orderId }
}

test('an exact charge replay with a later timestamp answers already and adds no ledger row', async () => {
  const w = await world(createStore)
  const { orderId } = await payAmp(w)
  assert.equal(await w.store.markPaid(orderId, 'ch_1', 102500, w.clock.now()), 'paid')
  assert.equal(await w.store.markPaid(orderId, 'ch_1', 102500, w.clock.now() + 60000), 'already')
  assert.equal(await state(w, orderId), 'paid')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
})

test('a different charge or a wrong amount on a paid order is refused and changes nothing', async () => {
  const w = await world(createStore)
  const { orderId } = await payAmp(w)
  assert.equal(await w.store.markPaid(orderId, 'ch_1', 102500, w.clock.now()), 'paid')
  await assert.rejects(w.store.markPaid(orderId, 'ch_2', 102500, w.clock.now()), /charge conflict/)
  await assert.rejects(w.store.markPaid(orderId, 'ch_1', 102499, w.clock.now()), /charge conflict/)
  assert.equal(await state(w, orderId), 'paid')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
})

test('a charge ID reused from another order is refused, the second order stays awaiting payment, and its own charge then pays it', async () => {
  const w = await world(createStore)
  const { orderId: first } = await payAmp(w)
  assert.equal(await w.store.markPaid(first, 'ch_1', 102500, w.clock.now()), 'paid')
  const { orderId: second } = await payFuse(w)

  await assert.rejects(w.store.markPaid(second, 'ch_1', 6499, w.clock.now()))
  assert.equal(await state(w, second), 'awaiting_payment')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])

  assert.equal(await w.store.markPaid(second, 'ch_2', 6499, w.clock.now()), 'paid')
  assert.equal(await state(w, second), 'paid')
  assert.deepEqual(await money(w), [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'charge', amount_grosz: 6499, stripe_id: 'ch_2' },
  ])
})

test('an event for a payment that is not ours is answered 200 and no order is created', async () => {
  const w = await world(createStore)
  w.bank.seed(foreignPayment)
  assert.equal(await handleStripeEvent(w.ports, w.bank.event('payment_intent.succeeded', 'pi_foreign'), 'proof-signed'), 200)
  assert.deepEqual(await w.sql('select count(*) as n from orders', []), [{ n: 0 }])
  assert.equal(await w.store.orderByPi('pi_foreign'), null)
})

// Proof 11: Does an order's state only move forward? (the second test's "Then" bullet is in the same test)

test('markPaid on an expired order is refused: it stays expired, the unit is free, and there is no money row', async () => {
  const w = await world(createStore)
  const { orderId } = await payAmp(w)
  assert.equal(await releaseOrder(w.ports, orderId), 'expired')
  await assert.rejects(w.store.markPaid(orderId, 'ch_1', 102500, w.clock.now()), /charge_needs_paid_order/)
  assert.equal(await state(w, orderId), 'expired')
  assert.equal(await freeOf(w, 'proof-amp'), 1)
  assert.deepEqual(await money(w), [])
})

test('markExpired on a paid order answers false and the state stays paid; the raw state update is refused by the database too', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  assert.equal(await state(w, orderId), 'paid')

  assert.equal(await w.store.markExpired(orderId, w.clock.now(), P), false)
  assert.equal(await state(w, orderId), 'paid')
  assert.equal(await freeOf(w, 'proof-amp'), 0)

  await assert.rejects(w.sql("update orders set state = 'awaiting_payment' where id = ?", [orderId]), /state_is_final/)
  assert.equal(await state(w, orderId), 'paid')
  await assert.rejects(w.sql('delete from orders where id = ?', [orderId]), /orders_are_final/)
  assert.deepEqual(await w.sql('select count(*) as n from orders where id = ?', [orderId]), [{ n: 1 }])
})

// Proof 12: Is each money movement recorded exactly once, and never changed?

test('each money movement is recorded once as its hand-written row, the sum is 102500, and the ledger refuses deletes and edits', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  assert.equal(await state(w, orderId), 'paid')

  const at = START / 1000
  w.bank.addMove({ paymentId: P, kind: 'refund', amount: -30000, stripeId: 're_1', at })
  w.bank.addMove({ paymentId: P, kind: 'refund_failed', amount: 30000, stripeId: 're_1', at })
  w.bank.addMove({ paymentId: P, kind: 'dispute', amount: -102500, stripeId: 'txn_1', at })
  w.bank.addMove({ paymentId: P, kind: 'dispute', amount: 102500, stripeId: 'txn_2', at })
  await syncOrder(w.ports, P)

  const ledger = [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'refund', amount_grosz: -30000, stripe_id: 're_1' },
    { kind: 'refund_failed', amount_grosz: 30000, stripe_id: 're_1' },
    { kind: 'dispute', amount_grosz: -102500, stripe_id: 'txn_1' },
    { kind: 'dispute', amount_grosz: 102500, stripe_id: 'txn_2' },
  ]
  assert.deepEqual(await money(w), ledger)
  assert.deepEqual(await w.sql('select sum(amount_grosz) as total from money', []), [{ total: 102500 }])

  await syncOrder(w.ports, P)
  for (const type of [
    'charge.refunded',
    'charge.refund.updated',
    'charge.dispute.funds_withdrawn',
    'charge.dispute.funds_reinstated',
  ]) {
    await handleStripeEvent(w.ports, w.bank.event(type, P), 'proof-signed')
  }
  assert.deepEqual(await money(w), ledger)

  await assert.rejects(w.sql('delete from money', []), /ledger_is_final/)
  await assert.rejects(w.sql('update money set amount_grosz = 0', []), /ledger_is_final/)
  assert.deepEqual(await money(w), ledger)
  await assert.rejects(w.store.recordMoney('00000000-0000-4000-8000-00000000dead', 'refund', -100, 're_orphan', w.clock.now()), /unknown_order/)
  assert.deepEqual(await money(w), ledger)
})

test('a refund or dispute replay is answered false and adds no row; a same-ID movement with another order or amount is refused; a refund_failed reversal may reuse the refund ID', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  const { orderId: second } = await payFuse(w)
  assert.equal(await w.store.markPaid(second, 'ch_2', 6499, w.clock.now()), 'paid')
  const at = START / 1000

  assert.equal(await w.store.recordMoney(orderId, 'refund', -30000, 're_1', at), true)
  assert.equal(await w.store.recordMoney(orderId, 'refund', -30000, 're_1', at + 60), false)
  await assert.rejects(w.store.recordMoney(second, 'refund', -30000, 're_1', at))
  await assert.rejects(w.store.recordMoney(orderId, 'refund', -100, 're_1', at))

  assert.equal(await w.store.recordMoney(orderId, 'dispute', -102500, 'txn_1', at), true)
  assert.equal(await w.store.recordMoney(orderId, 'dispute', -102500, 'txn_1', at + 60), false)
  await assert.rejects(w.store.recordMoney(second, 'dispute', -102500, 'txn_1', at))
  await assert.rejects(w.store.recordMoney(orderId, 'dispute', -1, 'txn_1', at))

  assert.equal(await w.store.recordMoney(orderId, 'refund_failed', 30000, 're_1', at), true)
  assert.deepEqual(await money(w), [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'charge', amount_grosz: 6499, stripe_id: 'ch_2' },
    { kind: 'refund', amount_grosz: -30000, stripe_id: 're_1' },
    { kind: 'refund_failed', amount_grosz: 30000, stripe_id: 're_1' },
    { kind: 'dispute', amount_grosz: -102500, stripe_id: 'txn_1' },
  ])
  assert.equal(await state(w, orderId), 'paid')
})

test('a money move naming another payment is refused before any movement is written, and the confirmed charge remains', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)
  w.bank.succeed(P)
  const bank = {
    ...w.ports.bank,
    moneyMoves: async () => [
      { paymentId: P, kind: 'refund', amount: -30000, stripeId: 're_1', at: START / 1000 },
      { paymentId: 'pi_foreign', kind: 'refund_failed', amount: 30000, stripeId: 're_2', at: START / 1000 },
    ],
  }
  await assert.rejects(syncOrder({ ...w.ports, bank }, P), /money move names another payment/)
  assert.equal(await state(w, orderId), 'paid')
  assert.deepEqual(await money(w), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
})

test('orderSummariesByPi: no IDs cost no query; 200 unknown IDs, a real one and its duplicate cost 3 chunked queries and return only the real order, which follows its payment to paid', async () => {
  const w = await world(createStore)
  const { orderId, P } = await payAmp(w)

  const beforeEmpty = w.statements()
  assert.equal((await w.store.orderSummariesByPi([])).size, 0)
  assert.equal(w.statements() - beforeEmpty, 0)

  const unknown = Array.from({ length: 200 }, (_, i) => `pi_unknown_${i}`)
  const beforeBatch = w.statements()
  const summaries = await w.store.orderSummariesByPi([...unknown, P, P])
  assert.equal(w.statements() - beforeBatch, 3)
  assert.deepEqual([...summaries], [[P, { state: 'awaiting_payment', totalGrosz: 102500 }]])

  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  assert.deepEqual([...(await w.store.orderSummariesByPi([P]))], [[P, { state: 'paid', totalGrosz: 102500 }]])
  assert.equal(await state(w, orderId), 'paid')
})
