// After Anna changes her email, does she still see the order she paid with the
// old one, and nobody else?
//
// Cannot lie: The change goes through the link sent to her new inbox. Then someone
// else opens an account with her old email and looks at their orders.

import { prove, customer, linkFor, openVerifyLink, openPage, userRow } from './shop.test.ts'
import { atCheckout } from './stand-ins/checkout.mjs'

prove('After Anna changes her email, does she still see the order she paid with the old one, and nobody else?', 'yes', async () => {
  const anna = await customer('anna')
  const ben = await customer('ben')
  const hers = await atCheckout('Anna@Example.com')
  const his = await atCheckout(ben.email)
  const listed = async (who) => ((await openPage(who, 'orders')).element?.props.orders ?? []).map((order) => order.orderNumber).join()
  await anna.send('/change-email', { body: { newEmail: 'anna-new@example.com', callbackURL: '/account?emailChanged=true' } })
  await openVerifyLink(anna, linkFor('anna-new@example.com', 'Verify'))
  if ((await userRow('anna-new@example.com'))?.id !== anna.userId) throw new Error('control: her email did not change')
  if ((await listed(anna)) !== hers.number) return 'her list no longer shows the order'
  if ((await listed(ben)) !== his.number) return 'Ben\'s list changed too'
  const next = await customer('anna')
  return (await listed(next)) === '' ? null : 'whoever opens an account with her old email sees it too'
})
