// Does the Sign Out All Devices button end Anna's session on every device?
//
// Cannot lie: She is signed in on two devices, the button is pressed on the real
// account page, and Ben stays signed in.

import { prove, customer, Browser, showAccount } from './shop.test.ts'

prove('Does the Sign Out All Devices button end Anna\'s session on every device?', 'yes', async () => {
  const anna = await customer('anna')
  const ben = await customer('ben')
  const phone = Object.assign(new Browser('anna-phone'), { email: anna.email, password: anna.password })
  await phone.signIn()
  if (!(await phone.session())) throw new Error('control: she was not signed in on her phone')
  const laptop = anna.copyTo('anna')
  const page = await showAccount(anna)
  await page.click('Sign Out All Devices')
  const alive = [(await laptop.session()) && 'this device', (await phone.session()) && 'her phone'].filter(Boolean)
  if (alive.length) return `she was still signed in on ${alive.join(' and ')}`
  if (!(await ben.session())) throw new Error('control: Ben was signed out too')
  return page.went.includes('/sign-in') ? null : 'the page did not leave for the sign-in page'
})
