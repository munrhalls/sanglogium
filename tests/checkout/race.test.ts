import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { sharedWorld, buyerOne, START } from './fixture.mjs'

// Proof 16: Does a real rush sell each unit once? Cannot lie: every call reads before any call writes, on separate connections, so a hold that reads and then writes sells amp twice; the 19 refusals show the calls really reached the database.

const ampLine = { offerId: 'proof-amp', qty: 1, title: 'Proof Amp', unitGrosz: 100000 }
const fuseLine = { offerId: 'proof-fuse', qty: 1, title: 'Proof Fuse', unitGrosz: 3999 }

const reserveInput = (idemKey: string, ipHash: string, line = ampLine, expectedTotal = 102500) => ({
  idemKey,
  requestHash: 'race',
  ipHash,
  lines: [line],
  email: buyerOne.email,
  name: buyerOne.name,
  phone: buyerOne.phone,
  shipTo: buyerOne.shipTo,
  shipMethod: 'proof-courier',
  shipGrosz: 2500,
  expectedTotal,
  replaces: null,
  now: START,
})

test('20 reserve calls for amp at once: exactly 1 ok and 19 refused held; amp free 0; one order line holds amp', async () => {
  const w = await sharedWorld(createStore, 20)
  const results = await Promise.all(
    w.stores.map((store, i) => store.reserve(reserveInput(`race-key-${i}`, `ip-race-${i}`))),
  )
  const ok = results.filter((r) => r.ok)
  const held = results.filter((r) => !r.ok && r.reason === 'held')
  assert.equal(ok.length, 1)
  assert.equal(held.length, 19)
  const [free] = await w.sql(`select free from offers where id = 'proof-amp'`, [])
  assert.equal(Number(free.free), 0)
  const [lines] = await w.sql(`select count(*) as n from order_lines where offer_id = 'proof-amp'`, [])
  assert.equal(Number(lines.n), 1)
})

test('10 reserve calls at once for fuse ×1 (total 6499) with the same idemKey, ipHash and body: all 10 ok with one order id; one order exists; fuse free 4', async () => {
  const w = await sharedWorld(createStore, 10)
  const results = await Promise.all(
    w.stores.map((store) => store.reserve(reserveInput('race-same-key', buyerOne.ipHash, fuseLine, 6499))),
  )
  assert.equal(results.every((r) => r.ok), true)
  assert.equal(new Set(results.map((r) => r.orderId)).size, 1)
  const [orders] = await w.sql(`select count(*) as n from orders`, [])
  assert.equal(Number(orders.n), 1)
  const [free] = await w.sql(`select free from offers where id = 'proof-fuse'`, [])
  assert.equal(Number(free.free), 4)
})
