import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne, buyerTwo, MIN } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'

// Proof 14: Are holds capped? Cannot lie: each refusal sits beside a Pay that succeeds with one thing changed.

test('a Pay of 6 fuse is refused as too many units; 5 fuse then succeeds', async () => {
  const w = await world(createStore)
  await w.store.addUnits('proof-fuse', 5)
  const six = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 6 }, 26494))
  assert.equal(six.ok, false)
  assert.equal(six.reason, 'too_many_units')
  const five = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 5 }, 22495))
  assert.equal(five.ok, true)
})

test('a fourth open hold by one IP is refused as too many holds; another buyer, or the same buyer after 16 min, succeeds', async () => {
  const w = await world(createStore)
  await w.store.addUnits('proof-fuse', 5)
  for (let i = 0; i < 3; i++) {
    const r = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 1 }, 6499))
    assert.equal(r.ok, true)
  }
  const fourth = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 1 }, 6499))
  assert.equal(fourth.ok, false)
  assert.equal(fourth.reason, 'too_many_holds')
  const two = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 1 }, 6499))
  assert.equal(two.ok, true)
  w.clock.advance(16 * MIN)
  const again = await pay(w.ports, payInput(buyerOne, { 'proof-fuse': 1 }, 6499))
  assert.equal(again.ok, true)
})
