import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne, buyerTwo, foreignPayment, START, MIN } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { syncOrder } from '@/features/checkout/commands/syncOrder'
import { runHousekeeping } from '@/features/checkout/commands/runHousekeeping'

// Proof 15: Does housekeeping put things right and report what needs a human? Cannot lie: the clean run must answer 200
// with no findings, so a housekeeping that always reports is caught; every other run names its findings exactly, so a
// missing or extra one shows.

const CRON_AUTH = 'Bearer proof-cron'
const ORDER_L = '00000000-0000-4000-8000-000000000009'

// The lost payment L: one no Pay made, seeded into the bank.
const lost = (lines: string, amount: number) => ({
  id: 'pi_lost',
  status: 'succeeded',
  amount,
  currency: 'pln',
  clientSecret: 'pi_lost_secret',
  metadata: {
    order_id: ORDER_L,
    lines,
    ship: 'proof-courier:2500',
    ship_to: JSON.stringify(buyerTwo.shipTo),
  },
  shipping: { name: buyerTwo.name, phone: buyerTwo.phone },
  receiptEmail: buyerTwo.email,
  charge: { id: 'ch_lost', amount },
  created: START / 1000,
})

type Sql = (text: string, args?: (string | number | null)[]) => Promise<Record<string, unknown>[]>

const piOf = async (w: { store: { orderView: (id: string) => Promise<{ stripePi: string | null } | null> } }, orderId: string) =>
  (await w.store.orderView(orderId))?.stripePi ?? null

const freeOf = async (sql: Sql, offerId: string) =>
  Number((await sql('select free from offers where id = ?', [offerId]))[0].free)

const moneyRows = (sql: Sql) => sql('select kind, amount_grosz, stripe_id from money order by stripe_id, kind')

const orderLines = (sql: Sql, orderId: string) =>
  sql('select offer_id, title, unit_grosz, qty from order_lines where order_id = ? order by offer_id', [orderId])

test('a clean run answers 200 with no findings and leaves the two orders in place', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  w.bank.succeed(await piOf(w, a.orderId))
  await syncOrder(w.ports, await piOf(w, a.orderId) ?? '')
  const b = await pay(w.ports, payInput(buyerTwo, { 'proof-fuse': 1 }, 6499))
  assert.ok(b.ok)
  w.bank.seed(foreignPayment)

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 200)
  assert.deepEqual(r.findings, [])
  assert.equal(Number((await w.sql('select count(*) as n from orders'))[0].n), 2)
})

test('a payment that succeeded with no event and no sync is synced: the order is paid with its charge row', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  w.bank.succeed(await piOf(w, a.orderId))

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 200)
  assert.deepEqual(r.findings, [])
  assert.equal((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
})

test('a foreign currency or inconsistent payment cannot rebuild an order or deduct stock', async () => {
  const payment = lost('proof-cable:1:25000', 27500)
  for (const change of [{ currency: 'eur' }, { amount: 27499 }, { charge: null }]) {
    const w = await world(createStore)
    w.bank.seed({ ...payment, ...change })
    assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 500, findings: ['failed pi_lost'] })
    assert.equal(await w.store.orderView(ORDER_L), null)
    assert.deepEqual(await moneyRows(w.sql), [])
    assert.equal(await freeOf(w.sql, 'proof-cable'), 2)
  }
})

test('a succeeded payment linked to a local order but missing its order reference is failed, and the order is left alone', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  const before = (await w.store.orderView(a.orderId))?.state
  const heldBefore = await freeOf(w.sql, 'proof-amp')
  const p = w.bank.peek(P)
  const { order_id: _orderId, ...metadata } = p.metadata
  w.bank.succeed(P)
  w.bank.seed({ ...p, status: 'succeeded', charge: { id: 'ch_1', amount: 102500 }, metadata })

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.deepEqual(r, { status: 500, findings: ['failed ' + P] })
  assert.equal((await w.store.orderView(a.orderId))?.state, before)
  assert.notEqual((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.equal(await freeOf(w.sql, 'proof-amp'), heldBefore)
  assert.deepEqual(await moneyRows(w.sql), [])
})

test('a lost order is rebuilt from Stripe as paid, with its line and charge row, and reported', async () => {
  const w = await world(createStore)
  w.bank.seed(lost('proof-cable:1:25000', 27500))

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, [`rebuilt ${ORDER_L}`])
  assert.equal((await w.store.orderView(ORDER_L))?.state, 'paid')
  assert.deepEqual(await orderLines(w.sql, ORDER_L), [
    { offer_id: 'proof-cable', title: 'Proof Cable', unit_grosz: 25000, qty: 1 },
  ])
  assert.deepEqual(await moneyRows(w.sql), [{ kind: 'charge', amount_grosz: 27500, stripe_id: 'ch_lost' }])
  assert.equal(await freeOf(w.sql, 'proof-cable'), 1)
})

test('a lost order is rebuilt with its offer ID as title when the catalogue is down, and the next sweep is clean', async () => {
  const w = await world(createStore)
  w.bank.seed(lost('proof-cable:1:25000', 27500))
  const ports = {
    ...w.ports,
    catalog: {
      ...w.ports.catalog,
      prices: async () => {
        throw new Error('catalogue down')
      },
    },
  }

  const r = await runHousekeeping(ports, CRON_AUTH)
  assert.deepEqual(r, { status: 500, findings: [`rebuilt ${ORDER_L}`, 'catalog unavailable pi_lost'] })
  assert.equal((await w.store.orderView(ORDER_L))?.state, 'paid')
  const lines = await orderLines(w.sql, ORDER_L)
  assert.deepEqual(lines, [{ offer_id: 'proof-cable', title: 'proof-cable', unit_grosz: 25000, qty: 1 }])
  const money = await moneyRows(w.sql)
  assert.deepEqual(money, [{ kind: 'charge', amount_grosz: 27500, stripe_id: 'ch_lost' }])
  assert.equal(await freeOf(w.sql, 'proof-cable'), 1)

  assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 200, findings: [] })
  assert.deepEqual(await orderLines(w.sql, ORDER_L), lines)
  assert.deepEqual(await moneyRows(w.sql), money)
  assert.equal(await freeOf(w.sql, 'proof-cable'), 1)
})

test('a rebuilt order that takes units not free reports the shortfall after the rebuild', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  w.bank.succeed(await piOf(w, a.orderId))
  await syncOrder(w.ports, await piOf(w, a.orderId) ?? '')
  w.bank.seed(lost('proof-amp:1:100000', 102500))

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, [`rebuilt ${ORDER_L}`, 'short proof-amp 1'])
  assert.equal((await w.store.orderView(ORDER_L))?.state, 'paid')
})

test('a lost payment whose amount is not its items plus shipping is failed, and no order is made', async () => {
  const w = await world(createStore)
  w.bank.seed(lost('proof-cable:1:25000', 27499))

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, ['failed pi_lost'])
  assert.equal(await w.store.orderView(ORDER_L), null)
  assert.equal(await freeOf(w.sql, 'proof-cable'), 2)
})

test('a release that fails is reported as the order, the payment and the stock, in that order', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  w.bank.seed({ ...w.bank.peek(P), status: 'succeeded', currency: 'eur', charge: { id: 'ch_1', amount: 102500 } })
  w.clock.advance(16 * MIN)
  await w.sql('update offers set free = free + 1 where id = ?', ['proof-fuse'])

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, ['failed ' + a.orderId, 'failed ' + P, 'stock proof-fuse'])
})

test('an abandoned order whose hold has ended is expired and its unit returned', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  w.clock.advance(16 * MIN)

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 200)
  assert.deepEqual(r.findings, [])
  assert.equal((await w.store.orderView(a.orderId))?.state, 'expired')
  assert.equal(await freeOf(w.sql, 'proof-amp'), 1)
})

test('a refund that Stripe sent with no event is recorded in the ledger', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = await piOf(w, a.orderId)
  w.bank.succeed(P ?? '')
  await syncOrder(w.ports, P ?? '')
  w.bank.addMove({ paymentId: P ?? '', kind: 'refund', amount: -10000, stripeId: 're_9', at: START / 1000 })

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 200)
  assert.deepEqual(r.findings, [])
  assert.deepEqual(await moneyRows(w.sql), [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'refund', amount_grosz: -10000, stripe_id: 're_9' },
  ])
})

test('a stock count that no longer matches its holds and sales is reported', async () => {
  const w = await world(createStore)
  await w.sql('update offers set free = free + 1 where id = ?', ['proof-fuse'])

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, ['stock proof-fuse'])
})

test('a paid order whose Stripe charge ID differs from its ledger charge, at the same amount, is reported without any write, and clean once restored', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  const original = w.bank.peek(P)
  const ledgerBefore = await moneyRows(w.sql)
  const stockBefore = await freeOf(w.sql, 'proof-amp')
  w.bank.seed({ ...original, charge: { id: 'ch_other', amount: 102500 } })

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.deepEqual(r, { status: 500, findings: [`charge ${a.orderId}`] })
  assert.equal((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), ledgerBefore)
  assert.equal(await freeOf(w.sql, 'proof-amp'), stockBefore)

  w.bank.seed(original)
  assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 200, findings: [] })
  assert.deepEqual(await moneyRows(w.sql), ledgerBefore)
})

test('a second charge row for a paid order is reported', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = await piOf(w, a.orderId)
  w.bank.succeed(P ?? '')
  await syncOrder(w.ports, P ?? '')
  await w.sql(
    "insert into money (order_id, kind, amount_grosz, stripe_id, at) values (?, 'charge', 102500, 'ch_double', ?)",
    [a.orderId, w.clock.now()],
  )

  const r = await runHousekeeping(w.ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, [`charge ${a.orderId}`])
})

test('damaged order copies cannot create an order or consume inventory', async () => {
  const payment = lost('proof-cable:1:25000', 27500)
  for (const fields of [
    { ship_to: '{' }, { ship_to: '{}' }, { ship: '2500' }, { lines: 'proof-cable:1:25e3' },
    { lines: 'proof-cable:1:12500,proof-cable:1:12500' },
  ]) {
    const w = await world(createStore)
    w.bank.seed({ ...payment, metadata: { ...payment.metadata, ...fields } })
    assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 500, findings: ['failed pi_lost'] })
    assert.equal(await w.store.orderView(ORDER_L), null)
    assert.equal(await freeOf(w.sql, 'proof-cable'), 2)
    assert.deepEqual(await moneyRows(w.sql), [])
  }
})

test('when all four reconciliation reads fail, each is named as failed and the run still answers 500', async () => {
  const w = await world(createStore)
  const boom = async () => {
    throw new Error('stripe down')
  }
  const ports = {
    ...w.ports,
    store: { ...w.ports.store, endedHolds: boom, checks: boom },
    bank: { ...w.ports.bank, succeededSince: boom, moneyMovesSince: boom },
  }

  assert.deepEqual(await runHousekeeping(ports, CRON_AUTH), {
    status: 500,
    findings: ['failed endedHolds', 'failed succeededSince', 'failed moneyMovesSince', 'failed checks'],
  })
})

test('a processing payment is clean before its deadline, reported as held after it, and settles on the next sweep', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  w.bank.process(P)

  assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 200, findings: [] })

  w.clock.advance(16 * MIN)
  const held = await runHousekeeping(w.ports, CRON_AUTH)
  assert.deepEqual(held, { status: 500, findings: ['held ' + a.orderId] })
  assert.equal(await freeOf(w.sql, 'proof-amp'), 0)
  assert.deepEqual(await moneyRows(w.sql), [])

  w.bank.succeed(P)
  assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 200, findings: [] })
  assert.equal((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
  assert.equal(await freeOf(w.sql, 'proof-amp'), 0)
})

test('a processing payment that succeeds during the payment scan settles with no stale held finding', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  w.bank.process(P)
  w.clock.advance(16 * MIN)
  const ports = {
    ...w.ports,
    bank: {
      ...w.ports.bank,
      succeededSince: async (since: number) => {
        w.bank.succeed(P)
        return w.bank.succeededSince(since)
      },
    },
  }

  assert.deepEqual(await runHousekeeping(ports, CRON_AUTH), { status: 200, findings: [] })
  assert.equal((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), [{ kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' }])
  assert.equal(await freeOf(w.sql, 'proof-amp'), 0)
})

test('when only the payment scan fails, a missed refund is still recorded and a stock discrepancy still reported', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = await piOf(w, a.orderId)
  w.bank.succeed(P ?? '')
  await syncOrder(w.ports, P ?? '')
  w.bank.addMove({ paymentId: P ?? '', kind: 'refund', amount: -10000, stripeId: 're_9', at: START / 1000 })
  await w.sql('update offers set free = free + 1 where id = ?', ['proof-fuse'])
  const ports = {
    ...w.ports,
    bank: {
      ...w.ports.bank,
      succeededSince: async () => {
        throw new Error('stripe down')
      },
    },
  }

  const r = await runHousekeeping(ports, CRON_AUTH)
  assert.equal(r.status, 500)
  assert.deepEqual(r.findings, ['failed succeededSince', 'stock proof-fuse'])
  assert.deepEqual(await moneyRows(w.sql), [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'refund', amount_grosz: -10000, stripe_id: 're_9' },
  ])
})

test('a payment that succeeds in the scan but reads as processing on the second lookup is failed once, leaves the ledger alone, and recovers on the next sweep', async () => {
  const w = await world(createStore)
  const a = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.ok(a.ok)
  const P = (await piOf(w, a.orderId)) ?? ''
  w.bank.succeed(P)
  w.bank.addMove({ paymentId: P, kind: 'refund', amount: -10000, stripeId: 're_9', at: START / 1000 })
  const before = (await w.store.orderView(a.orderId))?.state
  const heldBefore = await freeOf(w.sql, 'proof-amp')
  const ports = {
    ...w.ports,
    bank: {
      ...w.ports.bank,
      succeededSince: async (since: number) => {
        const found = await w.bank.succeededSince(since)
        w.bank.process(P)
        return found
      },
    },
  }

  assert.deepEqual(await runHousekeeping(ports, CRON_AUTH), { status: 500, findings: ['failed ' + P] })
  assert.equal((await w.store.orderView(a.orderId))?.state, before)
  assert.notEqual((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), [])
  assert.equal(await freeOf(w.sql, 'proof-amp'), heldBefore)

  w.bank.succeed(P)
  assert.deepEqual(await runHousekeeping(w.ports, CRON_AUTH), { status: 200, findings: [] })
  assert.equal((await w.store.orderView(a.orderId))?.state, 'paid')
  assert.deepEqual(await moneyRows(w.sql), [
    { kind: 'charge', amount_grosz: 102500, stripe_id: 'ch_1' },
    { kind: 'refund', amount_grosz: -10000, stripe_id: 're_9' },
  ])
})
