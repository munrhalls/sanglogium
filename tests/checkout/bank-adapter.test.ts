import { test } from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { createBank } from '@/features/checkout/adapters/stripe/bank'

// Proof 17: Does the real bank adapter keep Stripe's shapes and error kinds? Cannot lie: the stand-in client only records and replays; every expected value is written by hand from Stripe's documented shapes, and each error kind is tried with classes on both sides of the line.

type Obj = Record<string, unknown>
type Call = { method: string; args: unknown[] }

const START_S = 1767225600 // 2026-01-01T00:00Z in epoch seconds, as Stripe's `created`

// Stripe's SDK surface the adapter uses. Records each call, throws stand.fail when set, answers with Stripe-shaped objects.
function stripeStandIn() {
  const calls: Call[] = []
  const stand = {
    payment: {} as Obj, // answered by create, retrieve and cancel
    refunds: [] as Obj[],
    disputes: [] as Obj[],
    fail: undefined as unknown, // thrown by every method when set
  }
  const call = <T>(method: string, args: unknown[], answer: () => T): T => {
    calls.push({ method, args })
    if (stand.fail) throw stand.fail
    return answer()
  }
  const listOf = (items: Obj[]) => ({
    async *[Symbol.asyncIterator]() {
      yield* items
    },
  })
  const client = {
    paymentIntents: {
      create: (params: Obj, options: Obj) => call('paymentIntents.create', [params, options], () => stand.payment),
      retrieve: (id: string, options: Obj) => call('paymentIntents.retrieve', [id, options], () => stand.payment),
      cancel: (id: string, params: Obj, options: Obj) =>
        call('paymentIntents.cancel', [id, params, options], () => stand.payment),
      list: (params: Obj) => call('paymentIntents.list', [params], () => listOf([])),
    },
    refunds: { list: (params: Obj) => call('refunds.list', [params], () => listOf(stand.refunds)) },
    disputes: { list: (params: Obj) => call('disputes.list', [params], () => listOf(stand.disputes)) },
    webhooks: {
      constructEventAsync: (raw: string, signature: string, secret: string, tolerance: unknown, cryptoProvider: unknown) =>
        call('webhooks.constructEventAsync', [raw, signature, secret, tolerance, cryptoProvider], () => {
          if (signature !== 'proof-signed') {
            throw new Stripe.errors.StripeSignatureVerificationError({ message: 'proof' })
          }
          return JSON.parse(raw)
        }),
    },
  }
  return { client, stand, calls }
}

const bankWith = (client: unknown) => createBank(client as unknown as Stripe, 'proof-secret')

// A PaymentIntent in Stripe's real shape (alien content).
const intent = (over: Obj = {}): Obj => ({
  id: 'pi_proof_1',
  object: 'payment_intent',
  status: 'requires_payment_method',
  amount: 6499,
  currency: 'pln',
  client_secret: 'pi_proof_1_secret',
  metadata: { order_id: 'proof-order-1' },
  shipping: {
    name: 'Proof One',
    phone: '+48 500 000 001',
    address: { line1: 'Proofowa 1', postal_code: '00-001', city: 'Proofów', country: 'PL' },
  },
  receipt_email: 'one@proof.invalid',
  latest_charge: null,
  created: START_S,
  ...over,
})

const createInput = () => ({
  amount: 6499,
  metadata: {
    order_id: 'proof-order-1',
    lines: 'proof-fuse:1:3999',
    ship: 'proof-courier:2500',
    ship_to: '{"city":"Proofów"}',
  },
  shipping: {
    name: 'Proof One',
    phone: '+48 500 000 001',
    address: { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '1', city: 'Proofów' },
  },
  receiptEmail: 'one@proof.invalid',
  idempotencyKey: 'key-1',
})

test('receipt mode follows the Stripe payment, for both test and live intents', async () => {
  const { client, stand } = stripeStandIn()
  for (const livemode of [false, true]) {
    stand.payment = intent({ livemode, status: 'succeeded' })
    const payment = await bankWith(client).readPayment('pi_proof_1')
    assert.equal(payment.testMode, !livemode)
  }
})

test('createPayment sends paymentIntents.create with the order\'s fields and maps the answer to status requires_payment_method and no charge', async () => {
  const { client, stand, calls } = stripeStandIn()
  stand.payment = intent()
  const p = await bankWith(client).createPayment(createInput())
  assert.equal(calls[0].method, 'paymentIntents.create')
  const [params, options] = calls[0].args as [Obj, Obj]
  assert.equal(params.amount, 6499)
  assert.equal(params.currency, 'pln')
  assert.deepEqual(params.payment_method_types, ['card'])
  assert.equal(((params.payment_method_options as Obj).card as Obj).request_three_d_secure, 'any')
  assert.deepEqual(params.metadata, createInput().metadata)
  const shipping = params.shipping as Obj
  assert.equal(shipping.name, 'Proof One')
  assert.equal(shipping.phone, '+48 500 000 001')
  const address = shipping.address as Obj
  assert.equal(address.line1, 'Proofowa 1')
  assert.equal(address.postal_code, '00-001')
  assert.equal(address.city, 'Proofów')
  assert.equal(address.country, 'PL')
  assert.equal(params.receipt_email, 'one@proof.invalid')
  assert.equal(options.idempotencyKey, 'key-1')
  assert.equal(p.status, 'requires_payment_method')
  assert.equal(p.charge, null)
})

test('readPayment asks for latest_charge expanded; a succeeded payment with a succeeded charge maps charge, shipping, receiptEmail and created; with a failed charge, charge is null', async () => {
  const ok = stripeStandIn()
  ok.stand.payment = intent({
    status: 'succeeded',
    latest_charge: { id: 'ch_proof_1', object: 'charge', amount: 6499, status: 'succeeded' },
  })
  const p = await bankWith(ok.client).readPayment('pi_proof_1')
  assert.equal(ok.calls[0].method, 'paymentIntents.retrieve')
  assert.equal(ok.calls[0].args[0], 'pi_proof_1')
  assert.deepEqual((ok.calls[0].args[1] as Obj).expand, ['latest_charge'])
  assert.deepEqual(p.charge, { id: 'ch_proof_1', amount: 6499 })
  assert.deepEqual(p.shipping, { name: 'Proof One', phone: '+48 500 000 001' })
  assert.equal(p.receiptEmail, 'one@proof.invalid')
  assert.equal(p.created, START_S)

  const failed = stripeStandIn()
  failed.stand.payment = intent({
    latest_charge: { id: 'ch_proof_2', object: 'charge', amount: 6499, status: 'failed' },
  })
  assert.equal((await bankWith(failed.client).readPayment('pi_proof_1')).charge, null)
})

test('a Stripe connection, API or rate-limit error, or a plain Error from the client, each throws kind unavailable', async () => {
  const errors = [
    new Stripe.errors.StripeConnectionError({ message: 'proof' }),
    new Stripe.errors.StripeAPIError({ message: 'proof' }),
    new Stripe.errors.StripeRateLimitError({ message: 'proof' }),
    new Error('proof'),
  ]
  for (const err of errors) {
    const { client, stand } = stripeStandIn()
    stand.fail = err
    await assert.rejects(bankWith(client).createPayment(createInput()), (e: { kind?: unknown }) => e.kind === 'unavailable')
  }
})

test('a Stripe invalid-request, card or idempotency error each throws kind refused', async () => {
  const errors = [
    new Stripe.errors.StripeInvalidRequestError({ message: 'proof' }),
    new Stripe.errors.StripeCardError({ message: 'proof' }),
    new Stripe.errors.StripeIdempotencyError({ message: 'proof' }),
  ]
  for (const err of errors) {
    const { client, stand } = stripeStandIn()
    stand.fail = err
    await assert.rejects(bankWith(client).createPayment(createInput()), (e: { kind?: unknown }) => e.kind === 'refused')
  }
})

test('moneyMoves: a refund of 3000 gives refund -3000; a failed refund of 1000 gives refund -1000 and refund_failed +1000; a dispute with balance transactions -5000 and +5000 gives two dispute moves with those amounts and ids', async () => {
  const key = (m: { kind: string; stripeId: string }) => `${m.kind} ${m.stripeId}`
  const movesFor = async (refunds: Obj[], disputes: Obj[]) => {
    const { client, stand } = stripeStandIn()
    stand.refunds = refunds
    stand.disputes = disputes
    const found = await bankWith(client).moneyMoves('pi_proof_1')
    return found
      .map(({ kind, amount, stripeId }) => ({ kind, amount, stripeId }))
      .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
  }
  const refund = (id: string, amount: number, status: string): Obj => ({
    id,
    object: 'refund',
    amount,
    status,
    created: START_S,
    payment_intent: 'pi_proof_1',
  })
  const dispute: Obj = {
    id: 'dp_proof_1',
    object: 'dispute',
    amount: 5000,
    payment_intent: 'pi_proof_1',
    balance_transactions: [
      { id: 'txn_proof_a', amount: -5000, created: START_S },
      { id: 'txn_proof_b', amount: 5000, created: START_S },
    ],
  }

  assert.deepEqual(await movesFor([refund('re_proof_1', 3000, 'succeeded')], []), [
    { kind: 'refund', amount: -3000, stripeId: 're_proof_1' },
  ])
  assert.deepEqual(await movesFor([refund('re_proof_2', 1000, 'failed')], []), [
    { kind: 'refund', amount: -1000, stripeId: 're_proof_2' },
    { kind: 'refund_failed', amount: 1000, stripeId: 're_proof_2' },
  ])
  assert.deepEqual(await movesFor([], [dispute]), [
    { kind: 'dispute', amount: -5000, stripeId: 'txn_proof_a' },
    { kind: 'dispute', amount: 5000, stripeId: 'txn_proof_b' },
  ])
})

test('readEvent: a bad signature is refused; payment_intent.succeeded gives the object id; the charge and dispute events give the object payment_intent; any other type gives ""', async () => {
  const { client } = stripeStandIn()
  const b = bankWith(client)
  const event = (type: string, object: Obj) => JSON.stringify({ type, data: { object } })

  await assert.rejects(
    b.readEvent(event('payment_intent.succeeded', { id: 'pi_proof_1', object: 'payment_intent' }), 'forged'),
    (e: { kind?: unknown }) => e.kind === 'refused',
  )
  assert.equal(
    (await b.readEvent(event('payment_intent.succeeded', { id: 'pi_proof_1', object: 'payment_intent' }), 'proof-signed')).paymentId,
    'pi_proof_1',
  )
  for (const type of ['charge.refunded', 'charge.refund.updated', 'charge.dispute.funds_withdrawn']) {
    const found = await b.readEvent(
      event(type, { id: 'ch_proof_1', object: 'charge', payment_intent: 'pi_proof_1' }),
      'proof-signed',
    )
    assert.equal(found.paymentId, 'pi_proof_1')
  }
  assert.equal(
    (await b.readEvent(event('customer.created', { id: 'cus_proof_1', object: 'customer' }), 'proof-signed')).paymentId,
    '',
  )
})
