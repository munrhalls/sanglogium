import { checkoutKey } from '@/features/checkout/core/rules/checkoutKey'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { checkoutPay } from '@/features/checkout/commands/checkoutPay'
import { getReceipt } from '@/features/checkout/queries/getReceipt'
import { withPaidEmail } from '@/features/checkout/commands/withPaidEmail'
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

async function checkout(w: any, s: any, b: any, ipSecret = 'proof-ip') {
  return checkoutPay(
    { ...w.ports, botCheck: w.botCheck, sessions: { getCheckoutSession: async () => s }, ipSecret },
    { body: { requestKey: await checkoutKey(s, b.expectedTotal), ...b }, ip: IP },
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

test('retry after session save fails reuses the order and payment without holding stock twice', async (t) => {
  const w = await world(createStore)
  await import('./load.mjs')
  await import('./save-load.mjs')
  const { getPaymentPageData } = await import('@/features/checkout/queries/getPaymentPageData')
  const { idemKeyFor } = await import('@/features/checkout/state/idemKey')
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const tab = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => tab.set(key, value),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  const payRequest = ({ requestKey, grandTotal }: Awaited<ReturnType<typeof getPaymentPageData>>) =>
    body({ requestKey, idemKey: idemKeyFor(requestKey), expectedTotal: grandTotal })
  const quote = (s: ReturnType<typeof session>, stock = 5) => getPaymentPageData({
    store: w.store,
    sessions: { getCheckoutSession: async () => s },
    catalogue: {
      getPaymentProducts: async () => [{ _id: 'proof-fuse', name: 'Proof Fuse', imageUrl: null, stock }],
      getProductsByIds: async () => { throw new Error('unexpected catalogue lookup') },
    },
    catalog: w.catalog,
  })
  const first = session()
  const page = await quote(first)
  assert.equal(page.subtotal, 3999)
  assert.equal(page.shippingCost, 2500)
  assert.equal(page.grandTotal, 6499)
  const request = payRequest(page)
  assert.deepEqual([...tab.values()], [request.idemKey])
  first.save = async () => {
    throw new Error('simulated session save failure')
  }
  assert.deepEqual(await checkout(w, first, request), {
    status: 500, body: { ok: false, reason: 'error' },
  })
  assert.ok(first.orderId)
  const pi = await piOf(w, first.orderId)
  assert.ok(pi)

  // The browser still has the original cookie, without the unsaved order ID.
  const retry = session()
  const reloaded = await quote(retry)
  assert.equal(reloaded.requestKey, page.requestKey)
  assert.equal(reloaded.grandTotal, page.grandTotal)
  const saved = session()
  retry.save = async () => {
    retry.saves += 1
    saved.orderId = retry.orderId
  }
  const retryRequest = payRequest(reloaded)
  assert.equal(retryRequest.idemKey, request.idemKey)
  const result = await checkout(w, retry, retryRequest)
  assert.equal(result.status, 200)
  assert.ok(result.body.ok)
  assert.equal(result.body.clientSecret, w.bank.peek(pi).clientSecret)
  assert.equal(result.body.total, request.expectedTotal)
  assert.equal(retry.orderId, first.orderId)
  assert.equal(retry.saves, 1)
  assert.equal(w.bank.calls.filter(call => call.method === 'createPayment').length, 1)
  assert.deepEqual(await w.sql('select id, stripe_pi from orders'), [{ id: first.orderId, stripe_pi: pi }])

  w.bank.process(pi)
  const pending = await checkout(w, session({ orderId: saved.orderId }), payRequest(await quote(saved)))
  assert.deepEqual(pending, { status: 200, body: { ok: false, reason: 'processing', paymentId: pi } })
  assert.deepEqual(
    await getReceipt({ sessions: { getCheckoutSession: async () => saved }, bank: w.bank, catalog: w.catalog }, pending.body.paymentId),
    { kind: 'processing' },
  )
  assert.equal(w.bank.peek(pi).status, 'processing')

  w.bank.succeed(pi)
  // The redirect was lost. Pay again before the payment notification arrives.
  assert.equal((await w.store.orderView(first.orderId))?.state, 'awaiting_payment')
  const again = await checkout(w, session({ orderId: saved.orderId }), payRequest(await quote(saved)))
  assert.equal(again.status, 200)
  assert.ok(!again.body.ok && again.body.reason === 'paid_already')
  assert.equal(again.body.paymentId, pi)
  assert.equal((await w.store.orderView(first.orderId))?.state, 'paid')
  assert.equal(w.bank.calls.filter(call => call.method === 'createPayment').length, 1)

  // Follow the payment ID returned to the form, before the delayed notification.
  const sessions = { getCheckoutSession: async () => saved }
  const receipt = await getReceipt({ sessions, bank: w.bank, catalog: w.catalog }, again.body.paymentId)
  assert.equal(receipt.kind, 'succeeded')
  assert.deepEqual(receipt.receipt, receiptFor(first.orderId, 'Proof Fuse'))
  assert.equal(receipt.receipt.totalGrosz, request.expectedTotal)

  await syncOrder(w.ports, pi)
  assert.deepEqual(await w.sql('select id, state, total_grosz from orders'), [
    { id: first.orderId, state: 'paid', total_grosz: request.expectedTotal },
  ])
  assert.deepEqual(await w.sql('select order_id, kind, amount_grosz from money'), [
    { order_id: first.orderId, kind: 'charge', amount_grosz: request.expectedTotal },
  ])
  assert.deepEqual(await w.sql("select free from offers where id = 'proof-fuse'"), [{ free: 4 }])

  // The storefront has sold out by the time the buyer reloads the payment page.
  const redirectsTo = (url: string) => (error: any) => {
    assert.equal(error.digest.split(';')[2], url)
    return true
  }
  await assert.rejects(quote(session({ shippingCost: 0 })), redirectsTo('/checkout/shipping'))
  await assert.rejects(quote(session({ shippingCode: '' })), redirectsTo('/checkout/shipping'))
  await assert.rejects(quote(session(), 0), redirectsTo('/basket?error=out_of_stock&id=proof-fuse'))
  const changed = session({
    orderId: saved.orderId, basket: [{ productId: 'proof-fuse', quantity: 2 }], shippingFor: 'proof-fuse:2',
  })
  await assert.rejects(quote(changed, 0), redirectsTo('/basket?error=out_of_stock&id=proof-fuse'))
  await assert.rejects(quote(saved, 0), redirectsTo(`/checkout/success?payment_intent=${pi}`))
  const split = session({
    basket: [{ productId: 'proof-fuse', quantity: 1 }, { productId: 'proof-fuse', quantity: 1 }], shippingFor: 'proof-fuse:2',
  })
  await assert.rejects(quote(split, 1), redirectsTo('/basket?error=out_of_stock&id=proof-fuse'))
  const exact = await quote(split, 2)
  assert.equal(exact.subtotal, 7998)
  assert.equal(exact.grandTotal, 10498)
})

const refusals: [string, Record<string, any>, Record<string, any>][] = [
  ['an empty basket', { basket: [] }, {}],
  ['a free quote when shipping requires a price', { shippingCost: 0 }, {}],
  ['a fractional grosz', { shippingCost: 100.5 }, {}],
  ['a blank shipping service', { shippingCode: ' ' }, {}],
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

test('a receipt requires matching PLN amounts and readable order details', async () => {
  const w = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).body.ok, true)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)
  const paid = w.bank.peek(pi)
  const ports = { sessions: { getCheckoutSession: async () => s }, bank: w.bank, catalog: w.catalog }
  w.bank.seed({ ...paid, status: 'requires_capture', charge: null })
  assert.deepEqual(await getReceipt(ports, pi), { kind: 'processing' })
  for (const change of [
    { currency: 'eur' }, { amount: 6500 }, { charge: null }, { charge: { ...paid.charge, amount: 6498 } },
    { metadata: { ...paid.metadata, lines: 'proof-fuse:1:3998' } },
    { metadata: { ...paid.metadata, ship: 'courier:2499' } },
    { metadata: { ...paid.metadata, ship_to: '{' } },
    { metadata: { order_id: s.orderId } },
  ]) {
    w.bank.seed({ ...paid, ...change })
    assert.deepEqual(await getReceipt(ports, pi), { kind: 'unexpected' })
  }
  w.bank.seed(paid)
  const result = await getReceipt(ports, pi)
  assert.equal(result.kind, 'succeeded')
  assert.deepEqual(result.receipt, receiptFor(s.orderId, 'Proof Fuse'))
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

test('checking a receipt after the bank recovers reads the original payment without creating another', async () => {
  const w = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).body.ok, true)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)
  const ports = { sessions: { getCheckoutSession: async () => s }, bank: w.bank, catalog: w.catalog }
  w.bank.dark()
  assert.equal((await getReceipt(ports, pi)).kind, 'unexpected')
  w.bank.light()
  const result = await getReceipt(ports, pi)
  assert.equal(result.kind, 'succeeded')
  assert.deepEqual(result.receipt, receiptFor(s.orderId, 'Proof Fuse'))
  assert.equal(w.bank.calls.filter(call => call.method === 'createPayment').length, 1)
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

test('a receipt for a second payment with the same order metadata but another bank ID is verificationFailed', async () => {
  const w: any = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).body.ok, true)
  const pi = await piOf(w, s.orderId)
  assert.equal(s.orderPaymentId, pi)
  w.bank.succeed(pi)
  const paid = w.bank.peek(pi)
  const bank = { readPayment: async () => ({ ...paid, id: 'pi_other' }) }
  assert.deepEqual(
    await getReceipt({ sessions: { getCheckoutSession: async () => s }, bank, catalog: w.catalog }, pi),
    { kind: 'verificationFailed' },
  )
  const completed = session({ orderId: null, completedOrderId: s.orderId, completedPaymentId: 'pi_saved_other' })
  assert.deepEqual(
    await getReceipt({ sessions: { getCheckoutSession: async () => completed }, bank: w.bank, catalog: w.catalog }, pi),
    { kind: 'verificationFailed' },
  )
})

test('a matching completed receipt still opens beside a new open order, and a session with no saved bank ID still opens', async () => {
  const w: any = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).body.ok, true)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)
  const next = session({ orderId: randomUUID(), orderPaymentId: undefined, completedOrderId: s.orderId, completedPaymentId: pi })
  const ports = { sessions: { getCheckoutSession: async () => next }, bank: w.bank, catalog: w.catalog }
  const got = await getReceipt(ports, pi)
  assert.equal(got.kind, 'succeeded')
  assert.deepEqual(got.receipt, receiptFor(s.orderId, 'Proof Fuse'))
  const legacy = session({ orderId: s.orderId, orderPaymentId: undefined })
  assert.equal((await getReceipt({ sessions: { getCheckoutSession: async () => legacy }, bank: w.bank, catalog: w.catalog }, pi)).kind, 'succeeded')
})

test('getReceipt checks the approved total: consistent bank copy that disagrees with it is unexpected, for open and completed orders', async () => {
  const w: any = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).body.ok, true)
  const pi = await piOf(w, s.orderId)
  w.bank.succeed(pi)
  const open = { sessions: { getCheckoutSession: async () => s }, bank: w.bank, catalog: w.catalog }
  s.orderTotal = 6500
  assert.deepEqual(await getReceipt(open, pi), { kind: 'unexpected' })
  s.orderTotal = 6499
  assert.equal((await getReceipt(open, pi)).kind, 'succeeded')
  const done = session({ orderId: randomUUID(), orderTotal: 1, completedOrderId: s.orderId, completedOrderTotal: 6500, completedPaymentId: pi })
  const completed = { sessions: { getCheckoutSession: async () => done }, bank: w.bank, catalog: w.catalog }
  assert.deepEqual(await getReceipt(completed, pi), { kind: 'unexpected' })
  done.completedOrderTotal = 6499
  assert.equal((await getReceipt(completed, pi)).kind, 'succeeded')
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

test('Eris demo: interrupted checkout totals PLN 282.10 with one receipt, paid order, charge and stock deduction', async () => {
  await import('./load.mjs')
  await import('./save-load.mjs')
  const { beginSession, scriptRates, savedSnapshot } = await import('./save-stand.mjs')
  const { saveAddressAction } = await import('@/features/checkout/actions/saveAddressAction')
  const { saveShippingAction } = await import('@/features/checkout/actions/saveShippingAction')
  const { missingTestDetails } = await import('@/features/checkout/core/rules/testDetails')
  const { getPaymentPageData } = await import('@/features/checkout/queries/getPaymentPageData')
  const redirect = (url: string) => (error: any) => error.digest?.split(';')[2] === url

  // Recorded demo numbers, with an isolated offer and a simulated carrier.
  const w = await world(createStore)
  const id = 'demo-eris'
  await w.store.addUnits(id, 41)
  const catalog = { prices: async () => [{ id, title: 'Eris', unitGrosz: 25900 }] }
  w.ports.catalog = catalog
  beginSession({ basket: [{ productId: id, quantity: 1 }] })
  const { email, ...sample } = Object.fromEntries(missingTestDetails(new FormData()))
  await assert.rejects(saveAddressAction({ ...sample, regionCode: 'PL' }, email), redirect('/checkout/shipping'))
  scriptRates({ kind: 'ok', shippingOptions: [{
    provider: 'InPost', servicelevel: { name: 'Courier' }, rateId: 'inpost_inpostcourier',
    amount: 23.10, currency: 'PLN', estimatedDays: 2,
  }] })
  await assert.rejects(saveShippingAction('inpost_inpostcourier', 2310), redirect('/checkout/payment'))
  const original = savedSnapshot()
  const page = await getPaymentPageData({
    sessions: { getCheckoutSession: async () => session(original) },
    catalogue: { getPaymentProducts: async () => [{ _id: id, name: 'Eris', stock: 41, imageUrl: null }], getProductsByIds: async () => [] },
    catalog, store: w.store,
  })
  assert.deepEqual([page.subtotal, page.shippingCost, page.grandTotal], [25900, 2310, 28210])
  const request = body({ requestKey: page.requestKey, expectedTotal: page.grandTotal })
  const first = session(original)
  first.save = async () => { throw new Error('simulated lost session') }
  assert.equal((await checkout(w, first, request)).status, 500)
  const retry = session(original)
  const result = await checkout(w, retry, { ...request })
  assert.ok(result.body.ok)
  assert.equal(retry.orderId, first.orderId)
  const pi = await piOf(w, retry.orderId)
  w.bank.succeed(pi)
  await syncOrder(w.ports, pi)
  await syncOrder(w.ports, pi)
  const receipt = await getReceipt({ sessions: { getCheckoutSession: async () => retry }, bank: w.bank, catalog }, pi)
  assert.equal(receipt.kind, 'succeeded')
  assert.equal(receipt.receipt.orderId, retry.orderId)
  assert.equal(receipt.receipt.testMode, true)
  assert.equal(receipt.receipt.totalGrosz, page.grandTotal)
  assert.deepEqual(receipt.receipt.lines, [{ offerId: id, title: 'Eris', qty: 1, unitGrosz: 25900 }])
  assert.equal(w.bank.calls.filter(c => c.method === 'createPayment').length, 1)
  assert.deepEqual(await w.sql('select id, state, total_grosz from orders'), [{ id: retry.orderId, state: 'paid', total_grosz: 28210 }])
  assert.deepEqual(await w.sql('select order_id, kind, amount_grosz from money'), [{ order_id: retry.orderId, kind: 'charge', amount_grosz: 28210 }])
  assert.deepEqual(await w.sql('select free from offers where id = ?', [id]), [{ free: 40 }])
  const paid = await w.store.paidOrders(0)
  assert.equal(paid.length, 1)
  assert.equal(paid[0].id, receipt.receipt.orderId)
  assert.equal(paid[0].totalGrosz, receipt.receipt.totalGrosz)
  assert.deepEqual(paid[0].lines, receipt.receipt.lines)
})

test('another tab cannot silently replace the reviewed checkout at the same price', async () => {
  const w = await world(createStore)
  const request = body({ requestKey: await checkoutKey(session(), 6499) })
  const before = w.statements()
  for (const change of [
    { address: { ...address, streetNumber: '22' } }, { email: 'other@example.com' },
    { shippingCode: 'another-service' }, { basket: [{ productId: 'other', quantity: 1 }], shippingFor: 'other:1' },
  ]) {
    assert.deepEqual(await checkout(w, session(change), request), {
      status: 409, body: { ok: false, reason: 'checkout_changed' },
    })
  }
  assert.equal(w.statements(), before)
  assert.equal(w.bank.calls.length, 0)
  assert.equal(w.botCheck.calls.length, 0)
})

test('split quantities and a combined retry share one two-unit line and one payment', async () => {
  const w = await world(createStore)
  const one = { productId: 'proof-fuse', quantity: 1 }
  const split = session({ basket: [one, one], shippingFor: 'proof-fuse:2' })
  const joined = session({ basket: [{ ...one, quantity: 2 }], shippingFor: 'proof-fuse:2' })
  const request = body({ expectedTotal: 10498, requestKey: await checkoutKey(split, 10498) })
  assert.ok((await checkout(w, split, request)).body.ok)
  assert.ok((await checkout(w, joined, request)).body.ok)
  assert.equal(joined.orderId, split.orderId)
  assert.deepEqual(await w.sql('select offer_id, qty from order_lines'), [{ offer_id: 'proof-fuse', qty: 2 }])
  assert.deepEqual(await w.sql("select free from offers where id = 'proof-fuse'"), [{ free: 3 }])
  assert.equal(w.bank.calls.filter(c => c.method === 'createPayment').length, 1)
})

test('withPaidEmail writes to the buyer once per paid order, and a failed email never fails the payment', async () => {
  const w = await world(createStore)
  const s = session()
  assert.equal((await checkout(w, s, body())).status, 200)
  const told: any[] = []
  const store = withPaidEmail(async (order: any) => {
    told.push(order)
    throw new Error('email service down')
  }, w.store)
  assert.equal(await store.markPaid(s.orderId, 'ch_1', 6499, START), 'paid')
  assert.equal(await store.markPaid(s.orderId, 'ch_1', 6499, START), 'already')
  assert.deepEqual(told.map((o) => [o.id, o.email, o.totalGrosz]), [[s.orderId, 'one@proof.invalid', 6499]])
})
