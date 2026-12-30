// Does Anna's order list show all of her orders and none of Ben's?
//
// Cannot lie: Both have orders paid at checkout, one of them before the account
// was made, and older ones in the stand-in Sanity; the proof compares order
// numbers both ways.

import { prove, customer, order, openPage } from './shop.test.ts'
import { atCheckout } from './stand-ins/checkout.mjs'

prove('Does Anna\'s order list show all of her orders and none of Ben\'s?', 'yes', async () => {
  const early = await atCheckout('Anna@Example.com')
  const anna = await customer('anna')
  const ben = await customer('ben')
  const waiting = await atCheckout(anna.email, { paid: false })
  const hers = [early.number, (await atCheckout(anna.email)).number, order(anna).orderNumber, order(anna, { status: 'shipped' }).orderNumber]
  const his = [(await atCheckout(ben.email)).number, order(ben).orderNumber]
  const page = await openPage(anna, 'orders')
  const shown = (page.element?.props?.orders ?? []).map((doc) => doc.orderNumber).sort()
  const benPage = await openPage(ben, 'orders')
  if ((benPage.element?.props?.orders ?? []).length !== 2) throw new Error('control: Ben\'s page did not show his two orders')
  if (shown.includes(waiting.number)) return 'her list showed an order that was never paid'
  const leaked = shown.filter((number) => his.includes(number))
  if (leaked.length) return `her list showed Ben's ${leaked.join(', ')}`
  const missing = hers.filter((number) => !shown.includes(number))
  return missing.length ? `her list left out ${missing.join(', ')}` : null
})
