import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { world, payInput, buyerOne, buyerTwo, START, MIN } from './fixture.mjs'

// Proof 1: Is one unit never held by two orders? Cannot lie: buyer two's Pay differs only in key, contact and address, so only the hold can refuse it.
// Proof 2: Does a refused Pay leave stock and orders untouched? Cannot lie: the last Pay shows the amp line alone succeeds, so the refusal undid a hold it had taken.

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
