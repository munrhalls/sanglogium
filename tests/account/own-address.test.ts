// Can Anna sign in when the shop was built with another address than the one it
// runs on?
//
// Cannot lie: The shop in these proofs is built with an address that does not
// answer. Anna uses the real sign-in page, and the shop must know her afterwards.

import { prove, customer, showSignIn } from './shop.test.ts'

prove('Can Anna sign in when the shop was built with another address than the one it runs on?', 'yes', async () => {
  if (process.env.NEXT_PUBLIC_BASE_URL === process.env.BETTER_AUTH_URL) throw new Error('control: the shop was built with its own address')
  const anna = await customer('anna', { signIn: false })
  const page = await showSignIn(anna)
  await page.type('input[name="email"]', anna.email)
  await page.type('input[name="password"]', anna.password)
  await page.click('Sign In')
  if (!(await anna.session())) return 'the sign-in page did not sign her in'
  return page.went.includes('/account') ? null : 'the shop knew her, but the page did not take her to her account'
})
