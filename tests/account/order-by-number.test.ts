// If Anna is signed in, can she open Ben's order by typing its number?
//
// Cannot lie: Ben's orders really exist, one paid at checkout and one older, and
// Ben himself can open both.

import { prove, customer, order, openPage } from './shop.test.ts'
import { atCheckout } from './stand-ins/checkout.mjs'

prove('If Anna is signed in, can she open Ben\'s order by typing its number?', 'no', async () => {
  const anna = await customer('anna')
  const ben = await customer('ben')
  order(anna)
  await atCheckout(anna.email)
  for (const orderNumber of [order(ben).orderNumber, (await atCheckout(ben.email)).number]) {
    const asAnna = await openPage(anna, 'orders/[orderNumber]', { orderNumber })
    if (asAnna.element) return `her page showed Ben's order ${orderNumber}`
    const asBen = await openPage(ben, 'orders/[orderNumber]', { orderNumber })
    if (asBen.element?.props?.order?.orderNumber !== orderNumber) throw new Error('control: Ben could not open his own order')
  }
  return null
})
