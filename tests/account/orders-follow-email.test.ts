// After Anna changes her email, does she still see the order she paid with the
// old one, and nobody else?
//
// Cannot lie: The change goes through the links sent to her new inboxes, and her list
// is read after every click: after one that comes too late because the address got an
// account of its own, after Ben's, after one while the checkout's database is down.
// In the end someone else opens an account with her old email.

import { prove, customer, linkFor, openVerifyLink, openPage, userRow } from './shop.test.ts'
import { atCheckout, outage } from './stand-ins/checkout.mjs'

prove('After Anna changes her email, does she still see the order she paid with the old one, and nobody else?', 'yes', async () => {
  const anna = await customer('anna')
  const ben = await customer('ben')
  const hers = await atCheckout('Anna@Example.com')
  const his = await atCheckout(ben.email)
  const listed = async (who) => ((await openPage(who, 'orders')).element?.props.orders ?? []).map((order) => order.orderNumber).join()
  const linkTo = async (newEmail) => {
    await anna.send('/change-email', { body: { newEmail, callbackURL: '/account?emailChanged=true' } })
    return linkFor(newEmail, 'Verify')
  }
  const taken = await linkTo('cara@example.com')
  const cara = await customer('cara')
  const link = await linkTo('anna-new@example.com')
  const clicks = {
    'she opened a link to an address that now has its own account': () => openVerifyLink(anna, taken),
    'Ben opened her link': () => openVerifyLink(ben, link),
    'she opened it while the checkout\'s database was down': async () => {
      outage.moves = true
      await openVerifyLink(anna, link)
      outage.moves = false
    },
    'she opened it': () => openVerifyLink(anna, link),
  }
  for (const [what, click] of Object.entries(clicks)) {
    await click()
    if ((await listed(anna)) !== hers.number) return `after ${what}, her list no longer shows the order`
    if ((await listed(ben)) !== his.number || (await listed(cara)) !== '') return `after ${what}, someone else's list changed`
  }
  if ((await userRow('anna-new@example.com'))?.id !== anna.userId) throw new Error('control: her email did not change')
  const next = await customer('anna')
  return (await listed(next)) === '' ? null : 'whoever opens an account with her old email sees it too'
})
