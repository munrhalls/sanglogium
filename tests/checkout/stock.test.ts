import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { syncOrder } from '@/features/checkout/commands/syncOrder'
import { withStockCounts } from '@/features/checkout/commands/withStockCounts'
import { world, payInput, buyerOne, buyerTwo, START, MIN } from './fixture.mjs'

// Proof 1: Is one unit never held by two orders? Cannot lie: buyer two's Pay differs only in key, contact and address, so only the hold can refuse it.
// Proof 2: Does a refused Pay leave stock and orders untouched? Cannot lie: the last Pay shows the amp line alone succeeds, so the refusal undid a hold it had taken.
// Proof 19: Does the owner page know what is still to send and what lies on the shelf? Cannot lie: every refusal has a twin that succeeds with one thing changed.

const free = async (w, offerId) => (await w.sql('select free from offers where id = ?', [offerId]))[0].free

test('buyer two is refused held until the hold ends, amp stays at 0 free with one line, and a negative free is refused', async () => {
  const w = await world(createStore)
  const one = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(one.ok, true)
  const two = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(two.ok, false)
  assert.equal(two.reason, 'held')
  assert.equal(two.heldUntil, START + 15 * MIN)
  assert.equal(await free(w, 'proof-amp'), 0)
  assert.equal((await w.sql('select count(*) as n from order_lines where offer_id = ?', ['proof-amp']))[0].n, 1)
  await assert.rejects(w.sql("update offers set free = -1 where id = 'proof-amp'", []), /CHECK constraint failed/)
  assert.equal(await free(w, 'proof-amp'), 0)
  await assert.rejects(w.sql('update order_lines set qty = 2', []), /lines_are_final/)
  await assert.rejects(w.sql('delete from order_lines', []), /lines_are_final/)
  const lines = await w.sql('select count(*) as n, max(qty) as q from order_lines where offer_id = ?', ['proof-amp'])
  assert.deepEqual(lines, [{ n: 1, q: 1 }])
})

test('a refused Pay for amp and cable leaves stock and orders untouched, and amp alone then succeeds', async () => {
  const w = await world(createStore)
  const refused = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1, 'proof-cable': 3 }, 177500))
  assert.equal(refused.ok, false)
  assert.equal(refused.reason, 'sold')
  assert.equal(await free(w, 'proof-amp'), 1)
  assert.equal(await free(w, 'proof-cable'), 2)
  assert.equal((await w.sql('select count(*) as n from orders', []))[0].n, 0)
  assert.equal(w.bank.calls.filter((c) => c.method === 'createPayment').length, 0)
  const again = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(again.ok, true)
})

test('a Pay for a priced product with no offer is refused as unknown_offer, with no order and no payment', async () => {
  const w = await world(createStore)
  const unknown = await pay(w.ports, payInput(buyerOne, { 'proof-new': 1 }, 7500))
  assert.equal(unknown.ok, false)
  assert.equal(unknown.reason, 'unknown_offer')
  assert.equal((await w.sql('select count(*) as n from orders', []))[0].n, 0)
  assert.equal(w.bank.calls.filter((c) => c.method === 'createPayment').length, 0)
})

test('a fractional fuse Pay with a wrong total throws, leaving fuse at 5 free with no order and no payment, and a fractional addUnits is refused', async () => {
  const w = await world(createStore)
  await assert.rejects(pay(w.ports, payInput(buyerOne, { 'proof-fuse': 1.5 }, 8498.5)), /CHECK constraint failed/)
  assert.equal(await free(w, 'proof-fuse'), 5)
  assert.equal((await w.sql('select count(*) as n from orders', []))[0].n, 0)
  assert.equal(w.bank.calls.filter((c) => c.method === 'createPayment').length, 0)
  await assert.rejects(w.store.addUnits('proof-fuse', 0.5), /CHECK constraint failed/)
  assert.equal(await free(w, 'proof-fuse'), 5)
})

const DAY = 24 * 60 * MIN

// A paid order: the buyer pays and Stripe's answer is synced.
async function bought(w, buyer, lines, total) {
  const { ok, orderId } = await pay(w.ports, payInput(buyer, lines, total))
  assert.equal(ok, true)
  const pi = (await w.store.orderView(orderId)).stripePi
  w.bank.succeed(pi)
  await syncOrder(w.ports, pi)
  return { orderId, pi }
}

test('a paid order stays listed until it is sent, however old; 31 days after its parcel it leaves the list, and its id still finds it', async () => {
  const w = await world(createStore)
  const { orderId, pi } = await bought(w, buyerOne, { 'proof-fuse': 1 }, 6499)
  w.clock.advance(45 * DAY)
  const listed = () => w.store.paidOrders(w.clock.now() - 30 * DAY)
  const [waiting] = await listed()
  assert.equal(waiting.id, orderId)
  assert.equal(waiting.paymentId, pi)
  assert.equal(waiting.sent, null)
  const sentAt = w.clock.now()
  assert.equal(await w.store.markSent(orderId, 'PROOF0001', sentAt), true)
  assert.deepEqual((await listed())[0].sent, { tracking: 'PROOF0001', at: sentAt, emailed: false })
  w.clock.advance(31 * DAY)
  assert.deepEqual(await listed(), [])
  assert.deepEqual((await w.store.ordersById([orderId, 'no-such-order'])).map((o) => o.id), [orderId])
  assert.deepEqual(await w.store.buyers(), [{ orderId, name: 'Proof One', email: 'one@proof.invalid' }])
  assert.deepEqual([...await w.store.orderSummariesByPi([pi, 'pi_unknown'])].map(([id, order]) => [id, order.state]), [[pi, 'paid']])
})

test("a buyer's own orders open on a database that has no parcel table", async () => {
  const w = await world(createStore)
  const { orderId } = await bought(w, buyerOne, { 'proof-fuse': 1 }, 6499)
  await bought(w, buyerTwo, { 'proof-fuse': 1 }, 6499)
  await w.sql('drop table shipments')
  const orders = await w.store.ordersOf('ONE@proof.invalid')
  assert.deepEqual(orders.map((o) => [o.id, o.totalGrosz, o.lines.length]), [[orderId, 6499, 1]])
})

test('an order whose whole money went back can not be sent and stays in sight for 30 days from then; one refunded in part is still to send', async () => {
  const w = await world(createStore)
  const whole = await bought(w, buyerOne, { 'proof-fuse': 1 }, 6499)
  const part = await bought(w, buyerTwo, { 'proof-fuse': 1 }, 6499)
  const disputed = await bought(w, buyerOne, { 'proof-cable': 1 }, 27500)
  const late = await bought(w, buyerTwo, { 'proof-cable': 1 }, 27500)
  const at = START / 1000
  w.bank.addMove({ paymentId: whole.pi, kind: 'refund', amount: -6499, stripeId: 're_whole', at })
  w.bank.addMove({ paymentId: part.pi, kind: 'refund', amount: -1000, stripeId: 're_part', at })
  w.bank.addMove({ paymentId: disputed.pi, kind: 'dispute', amount: -27500, stripeId: 'txn_disputed', at })
  for (const { pi } of [whole, part, disputed]) await syncOrder(w.ports, pi)
  const back = Object.fromEntries((await w.store.paidOrders(START)).map((o) => [o.id, [o.refundedGrosz, o.disputedGrosz]]))
  assert.deepEqual(back, { [whole.orderId]: [6499, 0], [part.orderId]: [1000, 0], [disputed.orderId]: [0, 27500], [late.orderId]: [0, 0] })
  assert.equal(await w.store.markSent(whole.orderId, 'PROOF0001', w.clock.now()), false)
  assert.equal(await w.store.markSent(disputed.orderId, 'PROOF0002', w.clock.now()), false)
  assert.equal(await w.store.markSent(part.orderId, 'PROOF0003', w.clock.now()), true)
  const insert = 'insert into shipments (order_id, tracking, at) values (?, ?, ?)'
  await assert.rejects(w.sql(insert, [whole.orderId, 'PROOF0001', 1]), /money_returned/)
  await assert.rejects(w.sql(insert, ['no-such-order', 'PROOF0001', 1]), /order_not_paid/)
  const listed = async () => (await w.store.paidOrders(w.clock.now() - 30 * DAY)).map((o) => [o.id, o.disputedGrosz])
  w.clock.advance(31 * DAY)
  assert.deepEqual(await listed(), [[late.orderId, 0]])
  w.bank.addMove({ paymentId: late.pi, kind: 'dispute', amount: -27500, stripeId: 'txn_late', at: w.clock.now() / 1000 })
  await syncOrder(w.ports, late.pi)
  assert.deepEqual(await listed(), [[late.orderId, 27500]])
  w.clock.advance(31 * DAY)
  assert.deepEqual(await listed(), [])
})

test('an order is marked sent once and keeps its first number; undo lets the right number in; an unpaid order is never marked', async () => {
  const w = await world(createStore)
  const { orderId } = await bought(w, buyerOne, { 'proof-fuse': 1 }, 6499)
  const parcel = async () => (await w.store.ordersById([orderId]))[0].sent
  const first = { tracking: 'PROOF0001', at: START, emailed: false }
  assert.equal(await w.store.markSent(orderId, 'PROOF0001', START), true)
  assert.equal(await w.store.markSent(orderId, 'PROOF0002', START), false)
  await w.store.markEmailed(orderId, 'PROOF0002')
  assert.deepEqual(await parcel(), first)
  await w.store.markEmailed(orderId, 'PROOF0001')
  assert.deepEqual(await parcel(), { ...first, emailed: true })
  assert.equal(await w.store.undoSent(orderId), true)
  assert.equal(await w.store.undoSent(orderId), false)
  assert.equal(await w.store.markSent(orderId, 'PROOF0002', START), true)
  assert.deepEqual(await parcel(), { ...first, tracking: 'PROOF0002' })
  const unpaid = await pay(w.ports, payInput(buyerTwo, { 'proof-amp': 1 }, 102500))
  assert.equal(unpaid.ok, true)
  assert.equal(await w.store.markSent(unpaid.orderId, 'PROOF0003', START), false)
})

test('the shelf holds free, held and sold but unsent units; the owner sets it only from the number it holds, never below the reserved units', async () => {
  const w = await world(createStore)
  const { orderId } = await bought(w, buyerOne, { 'proof-fuse': 1 }, 6499)
  const held = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 2 }, 10498))
  assert.equal(held.ok, true)
  const fuse = async () => {
    const { free: units, reserved } = (await w.store.shelf()).find((o) => o.offerId === 'proof-fuse')
    return [units, reserved]
  }
  assert.deepEqual(await fuse(), [2, 3])
  assert.equal(await w.store.setShelf('proof-fuse', 4, 9), 'changed')
  assert.equal(await w.store.setShelf('proof-fuse', 5, 2), 'reserved')
  assert.deepEqual(await fuse(), [2, 3])
  assert.equal(await w.store.setShelf('proof-fuse', 5, 7), 'set')
  assert.deepEqual(await fuse(), [4, 3])
  assert.equal(await w.store.setShelf('proof-fuse', 7, 3), 'set')
  assert.deepEqual(await fuse(), [0, 3])
  assert.equal(await w.store.markSent(orderId, 'PROOF0001', START), true)
  assert.deepEqual(await fuse(), [0, 2])
  assert.equal(await w.store.setShelf('proof-new', 0, 4), 'set')
  assert.equal(await free(w, 'proof-new'), 4)
  assert.deepEqual(await w.store.checks(), [])
})

test('withStockCounts tells the storefront the new count after a set shelf, and nothing after a refused one', async () => {
  const w = await world(createStore)
  const told = []
  const board = { set: async (counts) => { told.push(counts) }, read: async () => [] }
  const store = withStockCounts({ stockCounts: board }, w.store)
  assert.equal(await store.setShelf('proof-amp', 9, 3), 'changed')
  assert.deepEqual(told, [])
  assert.equal(await store.setShelf('proof-amp', 1, 3), 'set')
  assert.deepEqual(told, [[{ id: 'proof-amp', stock: 3 }]])
})
