// When Anna opens a verification link that is too old, does the page say so
// instead of saying her email is verified?
//
// Cannot lie: The page is the one the shop sends her browser to. After a link
// opened in time, the same page says the email is verified.

import { prove, customer, linkFor, openVerifyLink, showSignIn, SHOP } from './shop.test.ts'
import { clock, minutes } from './stand-ins/world.mjs'

prove('When Anna opens a verification link that is too old, does the page say so instead of saying her email is verified?', 'yes', async () => {
  const anna = await customer('anna', { verify: false, signIn: false })
  const ben = await customer('ben', { verify: false, signIn: false })
  const wordsAfterLink = async (who) => {
    const to = new URL((await openVerifyLink(who, linkFor(who.email, 'Verify'))).location, SHOP)
    const page = await showSignIn(who, to.pathname + to.search)
    const words = page.text()
    page.close()
    return words
  }
  if (!/verified successfully/.test(await wordsAfterLink(ben))) throw new Error('control: after a good link the page did not say so')
  clock.forward(minutes(61))
  const words = await wordsAfterLink(anna)
  if (/verified successfully/.test(words)) return 'the page said her email is verified, though it is not'
  return /expired/.test(words) ? null : 'the page did not say what is wrong'
})
