import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, payInput, buyerOne, buyerTwo } from './fixture.mjs'
import { createStore } from '@/features/checkout/adapters/turso/store'
import { pay } from '@/features/checkout/commands/pay'
import { releaseOrder } from '@/features/checkout/commands/releaseOrder'
import { syncOrder } from '@/features/checkout/commands/syncOrder'

// Proofs 8 and 9: do units come back only when the payment can no longer happen, and does an expired order keep no personal data? (proofs.md)

test('a released order with an unpaid payment expires and its unit comes back', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  assert.equal(await releaseOrder(w.ports, O), 'expired')
  assert.equal((await w.store.orderView(O)).state, 'expired')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 1)
})

test('a released order whose payment succeeded is paid and its unit stays sold', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const P = (await w.store.orderView(O)).stripePi
  w.bank.succeed(P)
  assert.equal(await releaseOrder(w.ports, O), 'paid')
  assert.equal((await w.store.orderView(O)).state, 'paid')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a released order whose payment is processing stays held and its unit stays held', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const P = (await w.store.orderView(O)).stripePi
  w.bank.process(P)
  assert.equal(await releaseOrder(w.ports, O), 'held')
  assert.equal((await w.store.orderView(O)).state, 'awaiting_payment')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a released order while the bank is dark stays held and its unit stays held', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  w.bank.dark()
  assert.equal(await releaseOrder(w.ports, O), 'held')
  assert.equal((await w.store.orderView(O)).state, 'awaiting_payment')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a released order from a Pay the bank never answered for expires and its unit comes back', async () => {
  const w = await world(createStore)
  w.bank.dark()
  const refused = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(refused.ok, false)
  assert.equal(refused.reason, 'bank_unavailable')
  w.bank.light()
  const O = (await w.sql('select id from orders', []))[0].id
  assert.equal(await releaseOrder(w.ports, O), 'expired')
  assert.equal((await w.store.orderView(O)).state, 'expired')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 1)
})

test('a release that races a retried Pay cancels the new payment and expires the order', async () => {
  const w = await world(createStore)
  const first = payInput(buyerOne, { 'proof-amp': 1 }, 102500)
  const failing = { ...w.ports, store: { ...w.store, async attachPi() { throw new Error("server stopped") } } }
  await assert.rejects(pay(failing, first), { message: 'server stopped' })
  const O = (await w.sql('select id from orders', []))[0].id
  assert.equal((await w.sql('select stripe_pi from orders where id = ?', [O]))[0].stripe_pi, null)
  const sameInput = { ...first, sessionOrderId: O }
  let sent = false
  const ports = {
    ...w.ports,
    store: {
      ...w.store,
      async markExpired(...args) {
        if (!sent) {
          sent = true
          await pay(w.ports, sameInput)
        }
        return w.store.markExpired(...args)
      },
    },
  }
  assert.equal(await releaseOrder(ports, O), 'expired')
  const P = 'pi_1'
  assert.equal(w.bank.peek(P).status, 'canceled')
  assert.equal((await w.store.orderView(O)).state, 'expired')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 1)
})

test('a canceled payment of another order is not trusted: the release holds and its unit stays held', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const ports = { ...w.ports, bank: { ...w.bank, async cancelPayment(id, key) { return { ...(await w.bank.cancelPayment(id, key)), metadata: { order_id: 'other-order' } } } } }
  assert.equal(await releaseOrder(ports, O), 'held')
  assert.equal((await w.store.orderView(O)).state, 'awaiting_payment')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a failed cancel whose read shows a succeeded payment of another PI holds the release and its unit stays held', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const ports = { ...w.ports, bank: { ...w.bank,
    async cancelPayment() { throw new Error('bank cut') },
    async readPayment(id) { return { ...(await w.bank.readPayment(id)), id: 'pi_other', status: 'succeeded' } },
  } }
  assert.equal(await releaseOrder(ports, O), 'held')
  assert.equal((await w.store.orderView(O)).state, 'awaiting_payment')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a release that loses the expiry race to a paid order reports paid and its unit stays sold', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const ports = { ...w.ports, store: { ...w.store, async markExpired(...args) {
    await w.store.markPaid(O, 'ch_race', 102500, Date.now())
    return w.store.markExpired(...args)
  } } }
  assert.equal(await releaseOrder(ports, O), 'paid')
  assert.equal((await w.store.orderView(O)).state, 'paid')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
})

test('a release whose succeeded payment drifts before sync holds, not paid; the order stays awaiting and its unit held', async () => {
  for (const change of [{ metadata: {} }, { status: 'processing' }]) {
    const w = await world(createStore)
    const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
    assert.equal(paid.ok, true)
    const O = paid.orderId
    w.bank.succeed((await w.store.orderView(O)).stripePi)
    w.bank.cancelPayment = async () => { throw new Error('bank cut') }
    const read = w.bank.readPayment.bind(w.bank)
    let drifted = false
    w.bank.readPayment = async (id) => {
      const p = await read(id)
      if (drifted) return { ...p, ...change }
      if (p.status === 'succeeded') drifted = true
      return p
    }
    assert.equal(await releaseOrder(w.ports, O), 'held')
    assert.equal((await w.store.orderView(O)).state, 'awaiting_payment')
    assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 0)
  }
})

test('a failed create leaves its order expired and its unit free, with no release', async () => {
  const w = await world(createStore)
  w.bank.dark()
  const refused = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(refused.ok, false)
  assert.equal(refused.reason, 'bank_unavailable')
  assert.equal((await w.sql('select state from orders', []))[0].state, 'expired')
  assert.equal((await w.sql("select free from offers where id = 'proof-amp'", []))[0].free, 1)
})

test('an expired order erases email, name, phone, ship_to and ip_hash', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerOne, { 'proof-amp': 1 }, 102500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const before = (await w.sql('select email, name, phone, ship_to, ip_hash from orders where id = ?', [O]))[0]
  assert.equal(before.email, 'one@proof.invalid')
  assert.equal(before.name, 'Proof One')
  assert.equal(before.phone, '+48 500 000 001')
  assert.deepEqual(JSON.parse(before.ship_to), buyerOne.shipTo)
  assert.equal(before.ip_hash, 'ip-one')
  await releaseOrder(w.ports, O)
  const after = (await w.sql('select email, name, phone, ship_to, ip_hash from orders where id = ?', [O]))[0]
  assert.deepEqual(after, { email: null, name: null, phone: null, ship_to: null, ip_hash: null })
})

test('a paid order keeps email, name, phone and ship_to, and loses ip_hash', async () => {
  const w = await world(createStore)
  const paid = await pay(w.ports, payInput(buyerTwo, { 'proof-cable': 1 }, 27500))
  assert.equal(paid.ok, true)
  const O = paid.orderId
  const P = (await w.store.orderView(O)).stripePi
  const before = (await w.sql('select ip_hash from orders where id = ?', [O]))[0]
  assert.equal(before.ip_hash, 'ip-two')
  w.bank.succeed(P)
  await syncOrder(w.ports, P)
  const after = (await w.sql('select state, email, name, phone, ship_to, ip_hash from orders where id = ?', [O]))[0]
  assert.equal(after.state, 'paid')
  assert.equal(after.email, 'two@proof.invalid')
  assert.equal(after.name, 'Proof Two')
  assert.equal(after.phone, '+48 500 000 002')
  assert.deepEqual(JSON.parse(after.ship_to), buyerTwo.shipTo)
  assert.equal(after.ip_hash, null)
})
