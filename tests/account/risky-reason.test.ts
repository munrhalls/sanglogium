// If Anna signed in too long ago to change her password, is she told why she
// must sign in again, and brought back afterwards?
//
// Cannot lie: The proof follows the real pages one after the other and reads the
// words Anna reads.

import { prove, customer, showAccount, showSignIn } from './shop.test.ts'
import { clock, minutes } from './stand-ins/world.mjs'

prove('If Anna signed in too long ago to change her password, is she told why she must sign in again, and brought back afterwards?', 'yes', async () => {
  const anna = await customer('anna')
  clock.forward(minutes(6))
  const account = await showAccount(anna)
  await account.type('#currentPassword', anna.password)
  await account.type('#newPassword', 'anna-password-2')
  await account.type('#confirmPassword', 'anna-password-2')
  await account.click('Change Password')
  const [to] = account.went
  account.close()
  if (!to?.startsWith('/sign-in')) return 'the account page did not lead her to the sign-in page'
  const page = await showSignIn(anna, to)
  if (!/sign in again to make this change/.test(page.text())) return 'the sign-in page did not say why she is there'
  await page.type('input[name="email"]', anna.email)
  await page.type('input[name="password"]', anna.password)
  await page.click('Sign In')
  return page.went[0] === '/account' ? null : `after signing in she landed on ${page.went[0] ?? 'the same page'}`
})
