// If Anna has lost her phone, can she sign in on the sign-in page with a backup
// code?
//
// Cannot lie: Two-factor is really on: her password alone and a made-up code are
// refused on the same page first.

import { prove, customer, Browser, turnOnTwoFactor, showSignIn } from './shop.test.ts'

prove('If Anna has lost her phone, can she sign in on the sign-in page with a backup code?', 'yes', async () => {
  const anna = await customer('anna')
  const { problem } = await turnOnTwoFactor(anna)
  if (problem) throw new Error(`control: ${problem}`)
  const laptop = new Browser('anna-laptop')
  const page = await showSignIn(laptop)
  await page.type('input[name="email"]', anna.email)
  await page.type('input[name="password"]', anna.password)
  await page.click('Sign In')
  if (await laptop.session()) throw new Error('control: her password alone signed her in')
  if (!page.text().includes('backup code')) return 'the sign-in page has no place for one'
  await page.click('Lost your phone? Use a backup code')
  await page.type('#backupCode', 'aaaaa-aaaaa')
  await page.click('Verify and sign in')
  if (await laptop.session()) throw new Error('control: a made-up code signed her in')
  await page.type('#backupCode', anna.backupCodes[0])
  await page.click('Verify and sign in')
  if (!(await laptop.session())) return 'her backup code did not sign her in'
  return page.went.includes('/account') ? null : 'the shop knew her, but the page did not take her to her account'
})
