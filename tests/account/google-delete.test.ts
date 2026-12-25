// Can Anna, who only ever signs in with Google, delete her account from the
// account page?
//
// Cannot lie: She has no password in the stand-in database, and her row must be
// gone after the page and the emailed link.

import { prove, Browser, withGoogle, showAccount, linkFor, openDeleteLink, userRow } from './shop.test.ts'
import { rows } from './stand-ins/database.mjs'

prove('Can Anna, who only ever signs in with Google, delete her account from the account page?', 'yes', async () => {
  const anna = Object.assign(new Browser('anna'), { email: 'anna@example.com' })
  await withGoogle(anna, { sub: 'google-anna', email: anna.email })
  if ((await rows('account')).map((row) => row.providerId).join() !== 'google') throw new Error('control: Google is not her only way in')
  const page = await showAccount(anna)
  await page.click('Delete my account')
  if (page.document.querySelector('input[name="password"]')) return 'the page asks for a password she does not have'
  await page.click('Delete account')
  page.close()
  const link = linkFor(anna.email, 'deletion')
  if (!link) return 'the page sent her no link'
  await openDeleteLink(anna, link)
  return (await userRow(anna.email)) ? 'the link did not delete her account' : null
})
