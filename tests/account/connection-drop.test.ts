// If the connection drops or the shop fails while Anna signs in, does she read
// what happened and keep the email she typed?
//
// Cannot lie: The words and the typed email are read from the real sign-in page,
// and pressing the same button again once all is well signs her in.

import { prove, customer, showSignIn } from './shop.test.ts'
import { refuseOnce } from './stand-ins/database.mjs'

prove('If the connection drops or the shop fails while Anna signs in, does she read what happened and keep the email she typed?', 'yes', async () => {
  const anna = await customer('anna', { signIn: false })
  const troubles = {
    'the connection dropped': () => { anna.offline = true },
    'the sign-in database failed': () => refuseOnce(/from "user"/),
  }
  for (const [trouble, start] of Object.entries(troubles)) {
    const page = await showSignIn(anna)
    await page.type('input[name="email"]', anna.email)
    await page.type('input[name="password"]', anna.password)
    start()
    await page.click('Sign In')
    anna.offline = false
    const typed = page.document.querySelector('input[name="email"]')?.value
    if (typed !== anna.email) return `when ${trouble}, ${typed === undefined ? 'the page was gone' : 'the email she typed was gone'}`
    if (!page.document.querySelector('[role="alert"]')?.textContent) return `when ${trouble}, the page said nothing`
    await page.click('Sign In')
    if (!page.went.includes('/account')) throw new Error(`control: after ${trouble}, a second try did not sign her in`)
    page.close()
  }
  return null
})
