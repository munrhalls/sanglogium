import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne, buyerTwo, MIN } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { syncOrder } from '@/features/checkout/commands/syncOrder'
import { releaseOrder } from '@/features/checkout/commands/releaseOrder'
import { paymentRecovery, payRefusalSentence, startsFromBasket } from '@/features/checkout/core/rules/payRefusal'

const PAID_WARNING = 'This order is already paid. Please don’t pay again. Contact support if you can’t open your receipt.'
const PROCESSING_WARNING = "Your payment is still processing. Wait a few minutes and don't pay again. If it is still pending, contact support."
const HELD_NO_DEADLINE = 'An item is still reserved. Check availability again later or choose another item.'
const fmt = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

// Proofs 3–7 (docs/features/checkout/proofs.md). Each test starts from a fresh world.

const countCalls = (w, method) => w.bank.calls.filter((c) => c.method === method).length
const freeOf = async (w, offerId) => (await w.sql('select free from offers where id = ?', [offerId]))[0].free
const stateOf = async (w, orderId) => (await w.sql('select state from orders where id = ?', [orderId]))[0].state
const stripePiOf = async (w, orderId) =>
  (await w.sql('select stripe_pi from orders where id = ?', [orderId]))[0].stripe_pi
const linesOf = (w, orderId) =>
  w.sql('select offer_id, qty from order_lines where order_id = ? order by offer_id', [orderId])

// Proof 3: Is the order saved before its payment, and does the payment carry the whole order?

test('the order is saved as awaiting_payment before its payment exists, and the payment carries the whole order', async () => {
  const w = await world(createStore)
  let seen: unknown
  w.bank.onCreate = async (p) => {
    seen = await w.sql('select state from orders where id = ?', [p.idempotencyKey])
  }
  const r = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 2 }, 110498))
  assert.ok(r.ok)
  assert.deepEqual(seen, [{ state: 'awaiting_payment' }])
  const p = w.bank.calls.find((c) => c.method === 'createPayment').args[0]
  assert.equal(p.amount, 110498)
  assert.equal(p.idempotencyKey, r.orderId)
  assert.deepEqual(p.metadata, {
    order_id: r.orderId,
    lines: 'proof-amp:1:100000,proof-fuse:2:3999',
    ship: 'proof-courier:2500',
    ship_to: '{"regionCode":"PL","postalCode":"00-001","street":"Proofowa","streetNumber":"1","city":"Proofów"}',
  })
  assert.deepEqual(p.shipping, {
    name: 'Proof One',
    phone: '+48 500 000 001',
    address: { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '1', city: 'Proofów' },
  })
  assert.equal(p.receiptEmail, 'one@proof.invalid')
  assert.equal(await stripePiOf(w, r.orderId), 'pi_1')
  assert.equal(r.clientSecret, 'pi_1_secret')
  assert.equal(r.total, 110498)
})

test('a new payment whose id, order, currency or amount does not match is refused bank_unavailable, with no secret and no attached payment', async () => {
  for (const change of [{ id: '' }, { id: '   ' }, { metadata: { order_id: 'other' } }, { currency: 'eur' }, { amount: 102501 }]) {
    const w = await world(createStore)
    const create = w.bank.createPayment
    w.bank.createPayment = async (p) => ({ ...(await create.call(w.bank, p)), ...change })
    const r = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
    assert.deepEqual(r, { ok: false, reason: 'bank_unavailable' })
    assert.equal((await w.sql('select count(*) as n from orders where stripe_pi is not null', []))[0].n, 0)
    assert.equal(countCalls(w, 'createPayment'), 1)
  }
})

// Proof 4: Is a total other than the server's refused?

test('a shown total one grosz off is refused; the right total pays 6499 and the stored total cannot be rewritten', async () => {
  const w = await world(createStore)
  const off = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 1 }, 6498))
  assert.equal(off.ok ? 'ok' : off.reason, 'total_changed')
  assert.equal(off.ok ? null : off.total, 6499)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 0)

  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 1 }, 6499))
  assert.ok(r.ok)
  assert.equal(w.bank.peek((await w.store.orderView(r.orderId)).stripePi).amount, 6499)
  await assert.rejects(
    w.sql('update orders set items_grosz = 3998, total_grosz = 6498 where id = ?', [r.orderId]),
    /order_terms_final/,
  )
  assert.equal((await w.store.orderView(r.orderId)).totalGrosz, 6499)
})

test('a product with no price is refused as no_price, with every stock count and the bank untouched', async () => {
  const w = await world(createStore)
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-ghost': 1 }, 2500))
  assert.equal(r.ok ? 'ok' : r.reason, 'no_price')
  assert.equal(await freeOf(w, 'proof-amp'), 1)
  assert.equal(await freeOf(w, 'proof-cable'), 2)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 0)
})

// Proof 5: Does a retried Pay make no second order or payment?

test('a retried Pay returns the same order and payment; a reused key, a second PI and a Pay after paid are refused', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const second = await pay(w.ports, { ...input, sessionOrderId: first.orderId })
  assert.ok(second.ok)
  assert.equal(second.orderId, first.orderId)
  assert.equal(second.clientSecret, first.clientSecret)
  assert.equal(countCalls(w, 'createPayment'), 1)
  assert.equal(countCalls(w, 'cancelPayment'), 0)

  const reused = await pay(w.ports, { ...input, lines: [{ offerId: 'proof-fuse', qty: 1 }], expectedTotal: 6499, sessionOrderId: first.orderId })
  assert.equal(reused.ok ? 'ok' : reused.reason, 'key_reused')

  assert.equal(await w.store.attachPi(first.orderId, 'pi_other'), false)
  await assert.rejects(
    w.sql('update orders set stripe_pi = ? where id = ?', ['pi_other', first.orderId]),
    /order_terms_final/,
  )
  assert.equal(await stripePiOf(w, first.orderId), 'pi_1')

  w.bank.succeed('pi_1')
  await syncOrder(w.ports, 'pi_1')
  const paid = await pay(w.ports, input)
  assert.equal(paid.ok ? 'ok' : paid.reason, 'paid_already')
  assert.equal(countCalls(w, 'createPayment'), 1)
})

test('after the first order expired, the same key and the same Pay make a new order', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const o1 = await pay(w.ports, input)
  assert.ok(o1.ok)
  w.clock.advance(16 * MIN)
  assert.equal(await releaseOrder(w.ports, o1.orderId), 'expired')
  const again = await pay(w.ports, input)
  assert.ok(again.ok)
  assert.notEqual(again.orderId, o1.orderId)
  assert.equal(await freeOf(w, 'proof-amp'), 0)
})

test('a retry cannot reconfirm an authorized payment or expose a mismatched payment', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const pi = await stripePiOf(w, first.orderId)
  const payment = w.bank.peek(pi)
  w.bank.seed({ ...payment, status: 'requires_capture' })
  assert.deepEqual(await pay(w.ports, input), { ok: false, reason: 'processing' })
  assert.deepEqual(await pay(w.ports, { ...input, sessionOrderId: first.orderId }), { ok: false, reason: 'processing', paymentId: pi })
  for (const change of [{ currency: 'eur' }, { amount: 102501 }, { metadata: { order_id: 'other' } }]) {
    w.bank.seed({ ...payment, ...change })
    assert.deepEqual(await pay(w.ports, input), { ok: false, reason: 'bank_unavailable' })
  }
  assert.equal(await stateOf(w, first.orderId), 'awaiting_payment')
  assert.equal(countCalls(w, 'createPayment'), 1)
  assert.equal(countCalls(w, 'cancelPayment'), 0)
  assert.equal(await freeOf(w, 'proof-amp'), 0)
})

test('a Pay after the payment succeeded, with no event and no sync, is refused paid_already with its payment; the order is paid', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const p = (await w.store.orderView(first.orderId)).stripePi
  w.bank.succeed(p)
  const again = await pay(w.ports, input)
  assert.equal(again.ok ? 'ok' : again.reason, 'paid_already')
  assert.equal(again.ok ? null : again.paymentId, p)
  assert.equal(await stateOf(w, first.orderId), 'paid')
  assert.equal(countCalls(w, 'createPayment'), 1)
})

test('a payment the bank cancels on its own is refused bank_unavailable and its order expires; the same Pay once more makes a new order', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const p = (await w.store.orderView(first.orderId)).stripePi
  await w.bank.cancelPayment(p, 'proof-cancel')
  const again = await pay(w.ports, input)
  assert.equal(again.ok ? 'ok' : again.reason, 'bank_unavailable')
  assert.equal(await stateOf(w, first.orderId), 'expired')
  assert.equal(await freeOf(w, 'proof-amp'), 1)
  const third = await pay(w.ports, input)
  assert.ok(third.ok)
  assert.notEqual(third.orderId, first.orderId)
})

test('a same-session retry with the same key recovers a processing then succeeded payment with no catalogue lookup', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const pi = await stripePiOf(w, first.orderId)
  let lookups = 0
  w.ports.catalog = { prices: async () => { lookups++; throw new Error('catalogue must not be read') } }
  const retry = { ...input, sessionOrderId: first.orderId }

  w.bank.process(pi)
  assert.deepEqual(await pay(w.ports, retry), { ok: false, reason: 'processing', paymentId: pi })
  w.bank.succeed(pi)
  assert.deepEqual(await pay(w.ports, retry), { ok: false, reason: 'paid_already', paymentId: pi })
  assert.deepEqual(await pay(w.ports, retry), { ok: false, reason: 'paid_already', paymentId: pi })

  assert.equal(lookups, 0)
  assert.equal(countCalls(w, 'createPayment'), 1)
  assert.equal(await stateOf(w, first.orderId), 'paid')
  assert.equal((await w.sql("select count(*) as n from orders where state = 'paid'", []))[0].n, 1)
  assert.equal((await w.sql("select count(*) as n from money where kind = 'charge'", []))[0].n, 1)
  assert.equal(await freeOf(w, 'proof-amp'), 0)
})

test('a same-session retry whose pending payment does not match the order is refused bank_unavailable with no payment id', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const pi = await stripePiOf(w, first.orderId)
  w.bank.seed({ ...w.bank.peek(pi), amount: 102501 })
  assert.deepEqual(await pay(w.ports, { ...input, sessionOrderId: first.orderId }), { ok: false, reason: 'bank_unavailable' })
  assert.equal(await stateOf(w, first.orderId), 'awaiting_payment')
  assert.equal(countCalls(w, 'createPayment'), 1)
})

test('a new payment with a blank or whitespace client secret is refused bank_unavailable, the payment stays attached, and a retry with the secret restored returns the same order with one create', async () => {
  for (const blank of ['', '   ']) {
    const w = await world(createStore)
    const create = w.bank.createPayment
    w.bank.createPayment = async (p) => ({ ...(await create.call(w.bank, p)), clientSecret: blank })
    const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
    const first = await pay(w.ports, input)
    assert.deepEqual(first, { ok: false, reason: 'bank_unavailable' })
    const pi = await stripePiOf(w, (await w.sql('select id from orders', []))[0].id)
    assert.equal(pi, 'pi_1')
    assert.equal(await freeOf(w, 'proof-amp'), 0)
    w.bank.createPayment = create

    w.bank.seed({ ...w.bank.peek(pi), clientSecret: blank })
    const orderId = (await w.sql('select id from orders', []))[0].id
    const refused = await pay(w.ports, { ...input, sessionOrderId: orderId })
    assert.deepEqual(refused, { ok: false, reason: 'bank_unavailable' })
    assert.equal(countCalls(w, 'createPayment'), 1)
    assert.equal(await stateOf(w, orderId), 'awaiting_payment')

    w.bank.seed({ ...w.bank.peek(pi), clientSecret: pi + '_secret' })
    const ok = await pay(w.ports, { ...input, sessionOrderId: orderId })
    assert.ok(ok.ok)
    assert.equal(ok.orderId, orderId)
    assert.equal(ok.clientSecret, pi + '_secret')
    assert.equal(countCalls(w, 'createPayment'), 1)
  }
})

// Proof 6: Does changing the basket hand the held units to the new order with no gap?

test('changing the basket moves the held unit to the new order: the old payment is canceled, the old order expired, and buyer two is held out', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const p1 = (await w.store.orderView(o1.orderId)).stripePi
  const o2 = await pay(
    w.ports,
    payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
  )
  assert.ok(o2.ok)
  assert.notEqual(o2.orderId, o1.orderId)
  assert.equal(w.bank.peek(p1).status, 'canceled')
  assert.equal(await stateOf(w, o1.orderId), 'expired')
  assert.deepEqual(await linesOf(w, o2.orderId), [
    { offer_id: 'proof-amp', qty: 1 },
    { offer_id: 'proof-fuse', qty: 1 },
  ])
  assert.equal(await freeOf(w, 'proof-amp'), 0)
  assert.equal(await freeOf(w, 'proof-fuse'), 4)

  const held = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(held.ok ? 'ok' : held.reason, 'held')
})

test('a basket change while the old payment has succeeded is refused paid_already; the old order is paid', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  w.bank.succeed((await w.store.orderView(o1.orderId)).stripePi)
  const r = await pay(
    w.ports,
    payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
  )
  assert.equal(r.ok ? 'ok' : r.reason, 'paid_already')
  assert.equal(await stateOf(w, o1.orderId), 'paid')
  assert.equal(await freeOf(w, 'proof-amp'), 0)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 1)
})

test('a basket change while the old payment is processing is refused processing; the old order stays awaiting_payment', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const pi1 = (await w.store.orderView(o1.orderId)).stripePi
  w.bank.process(pi1)
  const r = await pay(
    w.ports,
    payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
  )
  assert.equal(r.ok ? 'ok' : r.reason, 'processing')
  assert.equal(r.ok ? null : r.paymentId, pi1)
  assert.equal(await stateOf(w, o1.orderId), 'awaiting_payment')
  assert.equal(await freeOf(w, 'proof-amp'), 0)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 1)
})

test('a basket change while the bank does not answer is refused bank_unavailable; the old order stays awaiting_payment', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  w.bank.dark()
  const r = await pay(
    w.ports,
    payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
  )
  assert.equal(r.ok ? 'ok' : r.reason, 'bank_unavailable')
  assert.equal(await stateOf(w, o1.orderId), 'awaiting_payment')
  assert.equal(await freeOf(w, 'proof-amp'), 0)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 1)
})

// Basket change where the bank answers, from cancel or from the fallback read, with a payment that is not the order's.
async function basketChangeAgainstMismatch(answer, via) {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const pi1 = (await w.store.orderView(o1.orderId)).stripePi
  const base = w.bank.peek(pi1)
  const refused = async () => {
    throw Object.assign(new Error('refused'), { kind: 'refused' })
  }
  if (via === 'cancel') {
    w.bank.cancelPayment = async () => answer(base)
  } else {
    w.bank.cancelPayment = refused
    w.bank.readPayment = async () => answer(base)
  }
  const r = await pay(
    w.ports,
    payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
  )
  assert.equal(r.ok ? 'ok' : r.reason, 'bank_unavailable')
  assert.equal(await stateOf(w, o1.orderId), 'awaiting_payment')
  assert.equal(await stripePiOf(w, o1.orderId), pi1)
  assert.equal(countCalls(w, 'createPayment'), 1)
  assert.equal(await freeOf(w, 'proof-amp'), 0)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(w.bank.peek(pi1).status, 'requires_payment_method')
}

const otherPi = (base) => ({ ...base, id: 'pi_other', status: 'canceled' })
const otherOrder = (base) => ({ ...base, metadata: { ...base.metadata, order_id: 'ord_other' }, status: 'canceled' })

test('a basket change whose cancel answers another payment id is refused bank_unavailable; the old order keeps its payment', () =>
  basketChangeAgainstMismatch(otherPi, 'cancel'))

test('a basket change whose cancel answers another order is refused bank_unavailable; the old order keeps its payment', () =>
  basketChangeAgainstMismatch(otherOrder, 'cancel'))

test('a basket change whose fallback read answers another payment id is refused bank_unavailable; the old order keeps its payment', () =>
  basketChangeAgainstMismatch(otherPi, 'read'))

test('a basket change whose fallback read answers another order is refused bank_unavailable; the old order keeps its payment', () =>
  basketChangeAgainstMismatch(otherOrder, 'read'))

test('a paid order in the session is refused paid_already with its payment, even under a new key; no new order is made', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const p = (await w.store.orderView(o1.orderId)).stripePi
  w.bank.succeed(p)
  await syncOrder(w.ports, p)
  const r = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 1 }, 6499, { sessionOrderId: o1.orderId }))
  assert.equal(r.ok ? 'ok' : r.reason, 'paid_already')
  assert.equal(r.ok ? null : r.paymentId, p)
  assert.equal((await w.sql('select count(*) as n from orders', []))[0].n, 1)
  assert.equal(await freeOf(w, 'proof-fuse'), 5)
  assert.equal(countCalls(w, 'createPayment'), 1)
})

// Proof 7: Does a Pay blocked only by an ended hold release it and succeed?

test('a Pay blocked only by an ended hold releases that hold and succeeds; buyer two gets the unit', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const p1 = (await w.store.orderView(o1.orderId)).stripePi
  w.clock.advance(16 * MIN)
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.ok(r.ok)
  assert.equal(w.bank.peek(p1).status, 'canceled')
  assert.equal(await stateOf(w, o1.orderId), 'expired')
  assert.deepEqual(await linesOf(w, r.orderId), [{ offer_id: 'proof-amp', qty: 1 }])
})

test('without the clock moving, the same Pay is refused held while the hold lives', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(r.ok ? 'ok' : r.reason, 'held')
})

test('a paid order, reached with no session under the same key after settlement, names its payment for recovery', async () => {
  const w = await world(createStore)
  const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const first = await pay(w.ports, input)
  assert.ok(first.ok)
  const p = (await w.store.orderView(first.orderId)).stripePi
  w.bank.succeed(p)
  const again = await pay(w.ports, input)
  assert.equal(again.ok ? 'ok' : again.reason, 'paid_already')
  assert.deepEqual(again.ok ? null : paymentRecovery(again), { paymentId: p, message: PAID_WARNING })
  assert.equal(countCalls(w, 'createPayment'), 1)
})

// Pure: the support fallback shown for paid and processing refusals.

test('a paid refusal with a real payment id names that payment with the receipt warning', () => {
  assert.deepEqual(paymentRecovery({ ok: false, reason: 'paid_already', paymentId: 'pi_1' }), { paymentId: 'pi_1', message: PAID_WARNING })
})

test('a processing refusal with a real payment id names that payment with the processing warning', () => {
  assert.deepEqual(paymentRecovery({ ok: false, reason: 'processing', paymentId: 'pi_1' }), { paymentId: 'pi_1', message: PROCESSING_WARNING })
})

test('a paid or processing refusal with no payment id, or a blank one, gives a null id and the same warning', () => {
  for (const paymentId of [undefined, '', '   ']) {
    assert.deepEqual(paymentRecovery({ ok: false, reason: 'paid_already', paymentId }), { paymentId: null, message: PAID_WARNING })
    assert.deepEqual(paymentRecovery({ ok: false, reason: 'processing', paymentId }), { paymentId: null, message: PROCESSING_WARNING })
  }
})

test('a refusal for any other reason gives no recovery', () => {
  for (const reason of ['bot', 'held', 'sold', 'bad_request', 'bank_unavailable']) {
    assert.equal(paymentRecovery({ ok: false, reason }), null)
  }
})

test('a Pay blocked by a paid order after the hold ended is refused sold; the paid order stays paid', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  w.bank.succeed((await w.store.orderView(o1.orderId)).stripePi)
  w.clock.advance(16 * MIN)
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(r.ok ? 'ok' : r.reason, 'sold')
  assert.equal(await stateOf(w, o1.orderId), 'paid')
})

// Held guidance: a fixed clock, no store.

const NOW = Date.UTC(2026, 11, 30, 12, 0, 0)

test('a held refusal with a deadline still in the future names that time with the reserved guidance', () => {
  const until = NOW + 90 * 1000
  assert.equal(payRefusalSentence({ ok: false, reason: 'held', heldUntil: until }, NOW), `An item is reserved. Check availability again after ${fmt(until)}, or choose another item.`)
})

test('a held refusal whose deadline is exactly now is treated as elapsed', () => {
  assert.equal(payRefusalSentence({ ok: false, reason: 'held', heldUntil: NOW }, NOW), HELD_NO_DEADLINE)
})

test('a held refusal whose deadline has passed gives the no-deadline guidance, never a time', () => {
  assert.equal(payRefusalSentence({ ok: false, reason: 'held', heldUntil: NOW - 1 }, NOW), HELD_NO_DEADLINE)
})

test('a held refusal with a missing, invalid, nonfinite or out-of-range deadline gives the no-deadline guidance, never epoch zero', () => {
  for (const heldUntil of [undefined, 0, NaN, Infinity, -Infinity, 8.64e15 + 1, 1e20]) {
    assert.equal(payRefusalSentence({ ok: false, reason: 'held', heldUntil }, NOW), HELD_NO_DEADLINE)
  }
})

test('an unknown offer refusal gives review guidance, not a retry', () => {
  assert.equal(
    payRefusalSentence({ ok: false, reason: 'unknown_offer' }, NOW),
    'An item in your basket is not recognized. Review your basket, remove the unavailable item, then check out again.',
  )
})

test('held and unknown offer refusals start from the basket; a refusal that is not basket-fixable does not', () => {
  assert.equal(startsFromBasket({ ok: false, reason: 'held' }), true)
  assert.equal(startsFromBasket({ ok: false, reason: 'unknown_offer' }), true)
  assert.equal(startsFromBasket({ ok: false, reason: 'bot' }), false)
  assert.equal(startsFromBasket({ ok: false, reason: 'processing' }), false)
})

test('a real overdue hold, still processing, makes buyer two see held with the no-deadline guidance', async () => {
  const w = await world(createStore)
  const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(o1.ok)
  w.bank.process((await w.store.orderView(o1.orderId)).stripePi)
  w.clock.advance(16 * MIN)
  const r = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(r.ok ? 'ok' : r.reason, 'held')
  assert.equal(r.ok ? null : payRefusalSentence(r, r.ok ? 0 : (r.heldUntil ?? 0) + 1), HELD_NO_DEADLINE)
})

// The bank says succeeded on the first read; every later read shows `change` instead.
function driftAfterSucceeded(w, change) {
  const read = w.bank.readPayment.bind(w.bank)
  let drifted = false
  w.bank.readPayment = async (id) => {
    const p = await read(id)
    if (drifted) return { ...p, ...change }
    if (p.status === 'succeeded') drifted = true
    return p
  }
}
const DRIFTS = [{ metadata: {} }, { status: 'processing' }]

test('a same-session retry whose succeeded payment drifts before sync is refused bank_unavailable, not paid; the order stays awaiting', async () => {
  for (const change of DRIFTS) {
    const w = await world(createStore)
    const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
    const first = await pay(w.ports, input)
    assert.ok(first.ok)
    const pi = await stripePiOf(w, first.orderId)
    w.bank.succeed(pi)
    driftAfterSucceeded(w, change)
    assert.deepEqual(await pay(w.ports, { ...input, sessionOrderId: first.orderId }), { ok: false, reason: 'bank_unavailable' })
    assert.equal(await stateOf(w, first.orderId), 'awaiting_payment')
    assert.equal(countCalls(w, 'createPayment'), 1)
    assert.equal(await freeOf(w, 'proof-amp'), 0)
  }
})

test('a Pay that reads a succeeded payment whose later read drifts is refused bank_unavailable, not paid; no new payment', async () => {
  for (const change of DRIFTS) {
    const w = await world(createStore)
    const input = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
    const first = await pay(w.ports, input)
    assert.ok(first.ok)
    const pi = await stripePiOf(w, first.orderId)
    w.bank.succeed(pi)
    driftAfterSucceeded(w, change)
    assert.deepEqual(await pay(w.ports, input), { ok: false, reason: 'bank_unavailable' })
    assert.equal(await stateOf(w, first.orderId), 'awaiting_payment')
    assert.equal(countCalls(w, 'createPayment'), 1)
    assert.equal(await freeOf(w, 'proof-amp'), 0)
  }
})

test('a basket change whose old payment succeeds then drifts before sync is refused bank_unavailable, not paid; the old order stays awaiting', async () => {
  for (const change of DRIFTS) {
    const w = await world(createStore)
    const o1 = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
    assert.ok(o1.ok)
    w.bank.succeed((await w.store.orderView(o1.orderId)).stripePi)
    w.bank.cancelPayment = async () => { throw new Error('bank cut') }
    driftAfterSucceeded(w, change)
    const r = await pay(
      w.ports,
      payInput(buyerOne, { 'proof-amp': 1, 'proof-fuse': 1 }, 106499, { sessionOrderId: o1.orderId }),
    )
    assert.deepEqual(r, { ok: false, reason: 'bank_unavailable' })
    assert.equal(await stateOf(w, o1.orderId), 'awaiting_payment')
    assert.equal(countCalls(w, 'createPayment'), 1)
    assert.equal(await freeOf(w, 'proof-amp'), 0)
    assert.equal(await freeOf(w, 'proof-fuse'), 5)
  }
})
