// The checkout's order store, on a database of its own: the shop's real store code, which shop.test.ts hands over,
// and its real table rules, in memory. The rest of the checkout (Stripe, prices, delivery) is not part of an account answer.

import { startDatabase } from '../../checkout/database.mjs'

const { db } = await startDatabase()
let store = null

export function openStore(createStore) {
  store = createStore(db)
}

export const ordersOf = (email) => store.ordersOf(email)
export const moveOrders = (from, to) => store.moveOrders(from, to)

let count = 0

// An order placed at checkout with this email: held first, then paid, unless `paid` is false.
export async function atCheckout(email, { paid = true, title = `Checkout Product ${count + 1}` } = {}) {
  count += 1
  await store.addUnits(`offer-${count}`, 1)
  const held = await store.reserve({
    idemKey: `key-${count}`, requestHash: `hash-${count}`, ipHash: `ip-${count}`,
    lines: [{ offerId: `offer-${count}`, qty: 1, title, unitGrosz: 10000 + count }],
    email, name: `Buyer ${count}`, phone: '+48600000000',
    shipTo: { regionCode: 'PL', postalCode: '00-001', street: 'Checkout Street', streetNumber: String(count), city: 'Warszawa' },
    shipMethod: 'dpd_dpdclassic', shipGrosz: 1500, expectedTotal: 11500 + count, replaces: null, now: Date.now(),
  })
  if (!held.ok) throw new Error(`control: the checkout refused an order (${held.reason})`)
  if (paid) await store.markPaid(held.orderId, `ch_${count}`, held.total, Date.now())
  // The short number the buyer sees after paying.
  return { id: held.orderId, number: held.orderId.slice(0, 8), title }
}
