// Can someone who has not confirmed Anna's email see the orders paid with it?
//
// Cannot lie: Sam is signed in with her email, through a Google account that
// never confirmed it. Once the link sent to her inbox is opened, the same
// session does see the order.

import { prove, Browser, withGoogle, openPage, exportFor, linkFor, openVerifyLink } from './shop.test.ts'
import { atCheckout } from './stand-ins/checkout.mjs'

prove('Can someone who has not confirmed Anna\'s email see the orders paid with it?', 'no', async () => {
  const email = 'anna@example.com'
  const order = await atCheckout(email)
  const sam = new Browser('sam')
  await withGoogle(sam, { sub: 'google-sam', email, verified: false })
  if ((await sam.session())?.user.emailVerified !== false) throw new Error('control: Sam is not signed in with an unconfirmed email')
  const seen = async () => [
    (await openPage(sam, 'orders')).element?.props.orders.length && 'the order list',
    (await openPage(sam, 'orders/[orderNumber]', { orderNumber: order.number })).element && 'the order page',
    (await exportFor(sam)).text.includes(order.id) && 'the export',
  ].filter(Boolean)
  const early = await seen()
  if (early.length) return `he saw her order in ${early.join(', ')}`
  await sam.send('/send-verification-email', { body: { email, callbackURL: '/sign-in' } })
  await openVerifyLink(sam, linkFor(email, 'Verify'))
  if ((await seen()).length !== 3) throw new Error('control: once the email is confirmed the order is still not shown')
  return null
})
