// If Anna signed in too long ago to change her password, or was signed out
// elsewhere, is she told why she must sign in again, and brought back afterwards?
//
// Cannot lie: The proof follows the real pages one after the other and reads the
// words Anna reads.

import { prove, customer, showAccount, showSignIn } from './shop.test.ts'
import { clock, minutes } from './stand-ins/world.mjs'

prove('If Anna signed in too long ago to change her password, or was signed out elsewhere, is she told why she must sign in again, and brought back afterwards?', 'yes', async () => {
  const anna = await customer('anna')
  const changePassword = async (account) => {
    await account.type('#currentPassword', anna.password)
    await account.type('#newPassword', 'anna-password-2')
    await account.type('#confirmPassword', 'anna-password-2')
    await account.click('Change Password')
  }
  const cases = [
    ['signed in long ago', () => clock.forward(minutes(6)), changePassword],
    ['signed out in another tab', () => anna.copyTo('anna').send('/sign-out', { body: {} }), (account) => account.click('Sign Out All Devices')],
  ]
  for (const [how, bringAbout, press] of cases) {
    const account = await showAccount(anna)
    await bringAbout()
    await press(account)
    const [to] = account.went
    const words = account.text()
    account.close()
    if (!to?.startsWith('/sign-in')) return `${how}, the account page did not lead her to the sign-in page${/Unauthorized/.test(words) ? ' and said "Unauthorized"' : ''}`
    const page = await showSignIn(anna, to)
    if (!/sign in again to make this change/.test(page.text())) return `${how}, the sign-in page did not say why she is there`
    await page.type('input[name="email"]', anna.email)
    await page.type('input[name="password"]', anna.password)
    await page.click('Sign In')
    page.close()
    if (page.went[0] !== '/account') return `${how}, after signing in she landed on ${page.went[0] ?? 'the same page'}`
  }
  return null
})
