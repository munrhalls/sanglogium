import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { handleStripeEvent } from '@/features/checkout/commands/handleStripeEvent'
import { runHousekeeping } from '@/features/checkout/commands/runHousekeeping'

// Proof 13: Does every gate refuse before the database or the bank is touched? Cannot lie: each refused call is paired with an accepted one that reaches the database, so the counter is shown to count; the unset secret shows an empty secret matches nothing.

test('a Pay with bot token fail is refused with no new statement and no bank call; with pass it reaches the database', async () => {
  const w = await world(createStore)
  const statementsBefore = w.statements()
  const bankCallsBefore = w.bank.calls.length
  const refused = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500, { botToken: 'fail' }))
  assert.equal(refused.ok, false)
  assert.equal(refused.reason, 'bot')
  assert.equal(w.statements(), statementsBefore)
  assert.equal(w.bank.calls.length, bankCallsBefore)
  await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(w.statements() > statementsBefore)
})

test('a forged Stripe event is refused with 400 and no new statement; with proof-signed it is accepted with 200 and reaches the database', async () => {
  const w = await world(createStore)
  const placed = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  const P = (await w.store.orderView(placed.orderId)).stripePi
  const statementsBefore = w.statements()
  assert.equal(await handleStripeEvent(w.ports, w.bank.event('payment_intent.succeeded', P), 'forged'), 400)
  assert.equal(w.statements(), statementsBefore)
  assert.equal(await handleStripeEvent(w.ports, w.bank.event('payment_intent.succeeded', P), 'proof-signed'), 200)
  assert.ok(w.statements() > statementsBefore)
})

test('housekeeping with a wrong or missing bearer is refused with 401 and no new statement or bank call; with the cron secret it reaches the database', async () => {
  const w = await world(createStore)
  const statementsBefore = w.statements()
  const bankCallsBefore = w.bank.calls.length
  assert.equal((await runHousekeeping(w.ports, 'Bearer wrong')).status, 401)
  assert.equal((await runHousekeeping(w.ports, null)).status, 401)
  assert.equal(w.statements(), statementsBefore)
  assert.equal(w.bank.calls.length, bankCallsBefore)
  await runHousekeeping(w.ports, 'Bearer proof-cron')
  assert.ok(w.statements() > statementsBefore)
})

test('housekeeping with an unset cron secret refuses an empty bearer with 401, no new statement and no bank call', async () => {
  const w = await world(createStore)
  const statementsBefore = w.statements()
  const bankCallsBefore = w.bank.calls.length
  assert.equal((await runHousekeeping({ ...w.ports, cronSecret: '' }, 'Bearer ')).status, 401)
  assert.equal(w.statements(), statementsBefore)
  assert.equal(w.bank.calls.length, bankCallsBefore)
})
