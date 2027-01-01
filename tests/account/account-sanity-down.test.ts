// If Sanity is down, can Anna still open her account page and change her
// password?
//
// Cannot lie: Every read and write to Sanity fails, her password is really
// changed on that page, and once Sanity is back the page shows what was missing.

import { prove, customer, showAccount } from './shop.test.ts'
import { rows } from './stand-ins/database.mjs'
import { outage } from './stand-ins/sanity.mjs'

prove('If Sanity is down, can Anna still open her account page and change her password?', 'yes', async () => {
  const anna = await customer('anna')
  const password = async () => (await rows('account')).find((row) => row.userId === anna.userId).password
  const before = await password()
  outage.reads = outage.writes = () => true
  const page = await showAccount(anna).catch(() => null)
  if (!page) return 'the page does not open'
  if (!/could not be loaded/.test(page.text())) return 'the page hides that something is missing'
  await page.type('#currentPassword', anna.password)
  await page.type('#newPassword', 'anna-password-2')
  await page.type('#confirmPassword', 'anna-password-2')
  await page.click('Change Password')
  page.close()
  if ((await password()) === before) return 'the page opens, but her password was not changed'
  outage.reads = outage.writes = null
  const later = await showAccount(anna)
  if (/could not be loaded/.test(later.text())) throw new Error('control: the page still says something is missing')
  return null
})
