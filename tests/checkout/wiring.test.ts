import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { checkoutPay } from '@/features/checkout/commands/checkoutPay'
import { getReceipt } from '@/features/checkout/queries/getReceipt'
import { withStockCounts } from '@/features/checkout/commands/withStockCounts'
import { hashIp } from '@/platform/utils/ipHash'
import { syncOrder } from '@/features/checkout/commands/syncOrder'
import { sweepCheckout } from '@/features/checkout/commands/sweepCheckout'
import { world, START, CRON } from './fixture.mjs'

// Proof 18: Do the request gate, the receipt and the stock counts hold? Cannot lie: every refusal is one change away from the complete call that succeeds; the stand-ins only record and answer.

const IP = '203.0.113.7'

const address = {
  firstName: 'Proof',
  lastName: 'One',
  phone: '+48 500 000 001',
  regionCode: 'PL',
  postalCode: '00-001',
  street: 'Proofowa',
  streetNumber: '1',
  city: 'Proofów',
}

// The stand-in session: the checkout session's fields, with save() counted. The complete session is session().
function session(change: Record<string, any> = {}): any {
  const s: any = {
    basket: [{ productId: 'proof-fuse', quantity: 1 }],
    address: { ...address },
    email: 'one@proof.invalid',
    shippingCode: 'proof-courier',
    shippingCost: 2500,
    shippingFor: 'proof-fuse:1',
    orderId: null,
    completedOrderId: null,
    saves: 0,
    ...change,
  }
  s.save = async () => {
    s.saves += 1
  }
  return s
}

// The complete body is body().
const body = (change: Record<string, any> = {}): any => ({
  idemKey: randomUUID(),
  botToken: 'pass',
  expectedTotal: 6499,
  ...change,
})

function checkout(w: any, s: any, b: any, ipSecret = 'proof-ip') {
  return checkoutPay(
    { ...w.ports, botCheck: w.botCheck, sessions: { getCheckoutSession: async () => s }, ipSecret },
    { body: b, ip: IP },
  )
}

const piOf = async (w: any, orderId: string) => (await w.store.orderView(orderId)).stripePi

const receiptFor = (orderId: string, title: string) => ({
  testMode: true,
  orderId,
  lines: [{ offerId: 'proof-fuse', qty: 1, unitGrosz: 3999, title }],
  shipMethod: 'proof-courier',
  shipGrosz: 2500,
  totalGrosz: 6499,
  name: 'Proof One',
  phone: '+48 500 000 001',
  email: 'one@proof.invalid',
  shipTo: { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '1', city: 'Proofów' },
})

// The stand-in stock-count board: set records each call, read answers nothing.
function stockBoard() {
  const sets: unknown[] = []
  return {
    sets,
    set: async (counts: unknown) => {
      sets.push(counts)
    },
    read: async () => [],
  }
}

test('the complete session and body are paid: 200 ok, the session holds the order id, and save() was called', async () => {
  const w: any = await world(createStore)
  const s = session()
  const r = await checkout(w, s, body())
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.ok(s.orderId)
  assert.equal((await w.store.orderView(s.orderId)).id, s.orderId)
  assert.ok(s.saves >= 1)
})

const refusals: [string, Record<string, any>, Record<string, any>][] = [
  ['an empty basket', { basket: [] }, {}],
  ['no email', { email: '' }, {}],
  ['no address', { address: null }, {}],
  ['shippingFor proof-fuse:2', { shippingFor: 'proof-fuse:2' }, {}],
  ['quantity 1.5', { basket: [{ productId: 'proof-fuse', quantity: 1.5 }] }, {}],
  ['quantity 0', { basket: [{ productId: 'proof-fuse', quantity: 0 }] }, {}],
  ['a city of 101 characters', { address: { ...address, city: 'x'.repeat(101) } }, {}],
  ['the postal code "abc"', { address: { ...address, postalCode: 'abc' } }, {}],
  ['the phone "abc"', { address: { ...address, phone: 'abc' } }, {}],
  ['an address in Germany', { address: { ...address, regionCode: 'DE' } }, {}],
  ['the email "one@proof"', { email: 'one@proof' }, {}],
  ['idemKey "x"', {}, { idemKey: 'x' }],
  ['expectedTotal 0', {}, { expectedTotal: 0 }],
]

for (const [name, sessionChange, bodyChange] of refusals) {
  test(`a Pay with ${name} is refused: 400 bad_request, no new statement, no bank call`, async () => {
    const w: any = await world(createStore)
    const before = w.statements()
    const r = await checkout(w, session(sessionChange), body(bodyChange))
    assert.equal(r.status, 400)
    assert.deepEqual(r.body, { ok: false, reason: 'bad_request' })
    assert.equal(w.statements(), before)
    assert.equal(w.bank.calls.length, 0)
  })
}

test('a Pay with no CHECKOUT_SECRET is refused: 500 error, no new statement', async () => {
  const w: any = await world(createStore)
  const before = w.statements()
  const r = await checkout(w, session(), body(), '')
  assert.equal(r.status, 500)
  assert.deepEqual(r.body, { ok: false, reason: 'error' })
  assert.equal(w.statements(), before)
})

test('getReceipt with a session holding neither orderId nor completedOrderId is verificationFailed, with no bank call', async () => {
  const w: any = await world(createStore)
  const r = await getReceipt(
    { sessions: { getCheckoutSession: async () => session({ orderId: null, completedOrderId: null }) }, bank: w.bank, catalog: w.catalog },
    'pi_1',
  )
  assert.equal(r.kind, 'verificationFailed')
  assert.equal(w.bank.calls.length, 0)
})

test('getReceipt for a succeeded payment whose order_id is not the session’s is verificationFailed', async () => {
  const w: any = await world(createStore)
  const paid = session()
  const r = await checkout(w, paid, body())
  assert.equal(r.status, 200)
  w.bank.succeed(await piOf(w, paid.orderId))
  const other = session({ orderId: randomUUID() })
  const got = await getReceipt(
    { sessions: { getCheckoutSession: async () => other }, bank: w.bank, catalog: w.catalog },
    await piOf(w, paid.orderId),
  )
  assert.equal(got.kind, 'verificationFailed')
})

test('getReceipt for the session’s succeeded payment is succeeded with the receipt, and with a throwing catalog the title is the offer id', async () => {
  const w: any = await world(createStore)
  const s = session()
  const r = await checkout(w, s, body())
  assert.equal(r.status, 200)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)
  const sessions = { getCheckoutSession: async () => s }
  const got = await getReceipt({ sessions, bank: w.bank, catalog: w.catalog }, pi)
  assert.equal(got.kind, 'succeeded')
  assert.deepEqual(got.receipt, receiptFor(s.orderId, 'Proof Fuse'))
  const down = { prices: async () => { throw new Error('sanity down') } }
  const gotDown = await getReceipt({ sessions, bank: w.bank, catalog: down }, pi)
  assert.equal(gotDown.kind, 'succeeded')
  assert.deepEqual(gotDown.receipt, receiptFor(s.orderId, 'proof-fuse'))
})

test('withStockCounts writes the unsold count after a markPaid that answered paid', async () => {
  const w: any = await world(createStore)
  const s = session()
  const r = await checkout(w, s, body())
  assert.equal(r.status, 200)
  const board = stockBoard()
  const store = withStockCounts({ stockCounts: board }, w.store)
  assert.equal(await store.markPaid(s.orderId, 'ch_1', 6499, START), 'paid')
  assert.deepEqual(board.sets, [[{ id: 'proof-fuse', stock: 4 }]])
})

test('withStockCounts writes the unsold count after addUnits', async () => {
  const w: any = await world(createStore)
  const board = stockBoard()
  const store = withStockCounts({ stockCounts: board }, w.store)
  assert.equal(await store.addUnits('proof-amp', 2), 3)
  assert.deepEqual(board.sets, [[{ id: 'proof-amp', stock: 3 }]])
})

test('withStockCounts: a board whose set throws still lets addUnits answer', async () => {
  const w: any = await world(createStore)
  let attempts = 0
  const board = { set: async () => { attempts++; throw new Error('sanity down') }, read: async () => [] }
  const store = withStockCounts({ stockCounts: board }, w.store)
  assert.equal(await store.addUnits('proof-amp', 2), 3)
  assert.equal(attempts, 2)
})

test('paidOrders lists the synced paid order with its details, and not the awaiting one', async () => {
  const w: any = await world(createStore)
  const a = session()
  const ra = await checkout(w, a, body())
  assert.equal(ra.status, 200)
  const pa = await piOf(w, a.orderId)
  w.bank.succeed(pa)
  await syncOrder(w.ports, pa)
  const b = session({ basket: [{ productId: 'proof-cable', quantity: 1 }], shippingFor: 'proof-cable:1' })
  const rb = await checkout(w, b, body({ expectedTotal: 27500 }))
  assert.equal(rb.body.ok, true)
  const listed = await w.store.paidOrders(START)
  assert.equal(listed.length, 1)
  const [o] = listed
  assert.equal(o.id, a.orderId)
  assert.equal(o.totalGrosz, 6499)
  assert.equal(o.email, 'one@proof.invalid')
  assert.equal(o.name, 'Proof One')
  assert.equal(o.phone, '+48 500 000 001')
  assert.deepEqual(o.shipTo, { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '1', city: 'Proofów' })
  assert.equal(o.shipMethod, 'proof-courier')
  assert.deepEqual(o.lines, [{ offerId: 'proof-fuse', qty: 1, unitGrosz: 3999, title: 'Proof Fuse' }])
})

test('hashIp: the same IPv6 /64 hashes alike, another /64 differs, and two IPv4 addresses differ', async () => {
  const h = async (ip: string) => await hashIp('proof-ip', ip)
  assert.equal(await h('2001:db8:1:2:aaaa::1'), await h('2001:db8:1:2:bbbb:cccc:dddd:9'))
  assert.notEqual(await h('2001:db8:1:2:aaaa::1'), await h('2001:db8:1:3::1'))
  assert.notEqual(await h('203.0.113.7'), await h('203.0.113.8'))
})

test('A failed stock sweep reports failure and a later sweep repairs the last sale without repeating it', async () => {
  const w: any = await world(createStore)
  const s = session({ basket: [{ productId: 'proof-amp', quantity: 1 }], shippingFor: 'proof-amp:1' })
  const result = await checkout(w, s, body({ expectedTotal: 102500 }))
  assert.equal(result.body.ok, true)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)

  let offline = true
  let displayed = 1
  const stockCounts = {
    read: async () => [{ id: 'proof-amp', stock: displayed, reservedStock: 0 }],
    set: async (counts: { id: string; stock: number }[]) => {
      if (offline) throw new Error('stock write unavailable')
      for (const row of counts) if (row.id === 'proof-amp') displayed = row.stock
    },
  }
  const ports = { ...w.ports, stockCounts, store: withStockCounts({ stockCounts }, w.store) }
  await syncOrder(ports, pi)
  const orders = await w.store.paidOrders(START)
  assert.equal(orders.length, 1)
  assert.equal(displayed, 1)

  const sweep = () => sweepCheckout(ports, `Bearer ${CRON}`)
  assert.deepEqual(await sweep(), { status: 500, findings: ['storefront stock reconciliation failed'] })
  offline = false
  assert.deepEqual(await sweep(), { status: 200, findings: [] })
  assert.equal(displayed, 0)
  assert.deepEqual(await w.store.paidOrders(START), orders)
})

test('A competing sale invalidates the first write and the retry publishes the fresh count', async () => {
  const w: any = await world(createStore)
  const cable = () => session({ basket: [{ productId: 'proof-cable', quantity: 1 }], shippingFor: 'proof-cable:1' })
  const first = cable()
  const second = cable()
  for (const s of [first, second]) {
    const result = await checkout(w, s, body({ expectedTotal: 27500 }))
    assert.equal(result.body.ok, true)
  }
  const firstPi = await piOf(w, first.orderId)
  const secondPi = await piOf(w, second.orderId)
  let revision = 'before'
  let displayed = 2
  const attempts: unknown[] = []
  const stockCounts = {
    read: async () => [],
    revisions: async (ids: string[]) => new Map(ids.map(id => [id, revision])),
    set: async (counts: { id: string; stock: number }[], revisions?: Map<string, string>) => {
      const [{ id, stock }] = counts
      attempts.push([id, stock, revisions?.get(id)])
      if (attempts.length === 1) {
        w.bank.succeed(secondPi)
        await syncOrder(w.ports, secondPi)
        revision = 'after'
      }
      if (revisions?.get(id) !== revision) throw new Error('revision conflict')
      displayed = stock
    },
  }
  w.bank.succeed(firstPi)
  await syncOrder({ ...w.ports, store: withStockCounts({ stockCounts }, w.store) }, firstPi)
  assert.deepEqual(attempts, [['proof-cable', 1, 'before'], ['proof-cable', 0, 'after']])
  assert.equal(displayed, 0)
  assert.equal((await w.store.paidOrders(START)).length, 2)
})

test('A sale between the daily scan and repair cannot put a sold-out item back on display', async () => {
  const w: any = await world(createStore)
  const s = session({ basket: [{ productId: 'proof-amp', quantity: 1 }], shippingFor: 'proof-amp:1' })
  const result = await checkout(w, s, body({ expectedTotal: 102500 }))
  assert.equal(result.body.ok, true)
  const pi = await piOf(w, s.orderId)
  let displayed = 2
  const writes: unknown[] = []
  const stockCounts = {
    read: async () => {
      // The sweep has read one unsold unit. A concurrent sale publishes zero.
      const snapshot = [{ id: 'proof-amp', stock: displayed, reservedStock: 0 }]
      w.bank.succeed(pi)
      await syncOrder(w.ports, pi)
      displayed = 0
      return snapshot
    },
    revisions: async () => new Map([['proof-amp', 'sold']]),
    set: async (counts: { id: string; stock: number }[], revisions?: Map<string, string>) => {
      for (const { id, stock } of counts) {
        writes.push([id, stock, revisions?.get(id)])
        displayed = stock
      }
    },
  }
  const answer = await sweepCheckout({ ...w.ports, stockCounts }, `Bearer ${CRON}`)
  assert.deepEqual(answer, { status: 200, findings: [] })
  assert.deepEqual(writes, [['proof-amp', 0, 'sold']])
  assert.equal(displayed, 0)
  assert.equal((await w.store.paidOrders(START)).length, 1)
})
