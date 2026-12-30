// When a delete link cannot be used, does Anna land on a page that says why?
//
// Cannot lie: Each reason is brought about for real and her account must still be
// there; at the end a good link deletes it, and the page says that too.

import { prove, customer, Browser, order, askToDelete, openDeleteLink, showAccount, showSignIn, userRow, SHOP } from './shop.test.ts'
import { outage, put } from './stand-ins/sanity.mjs'
import { clock, minutes } from './stand-ins/world.mjs'

prove('When a delete link cannot be used, does Anna land on a page that says why?', 'yes', async () => {
  const anna = await customer('anna')
  const wordsAfter = async (browser, link) => {
    const { status, location } = await openDeleteLink(browser, link)
    if (status !== 302) return `raw error ${status}`
    const to = new URL(location, SHOP)
    const page = await (to.pathname === '/account' ? showAccount : showSignIn)(browser, to.pathname + to.search)
    const words = page.text()
    page.close()
    return words
  }
  const { link } = await askToDelete(anna)
  const open = order(anna, { status: 'processing' })
  const reasons = [
    ['opened in another browser', () => new Browser('anna-phone'), /sign in here first/],
    ['opened with an order on its way', () => anna, /order on its way/],
    ['opened while Sanity is down', () => { put({ ...open, status: 'delivered' }); outage.reads = outage.writes = () => true; return anna }, /problem on our side/],
    ['opened long after signing in', () => { outage.reads = outage.writes = null; clock.forward(minutes(61)); return anna }, /sign in here first/],
    ['too old', async () => { await anna.signIn(); return anna }, /expired/],
  ]
  for (const [why, browser, words] of reasons) {
    const read = await wordsAfter(await browser(), link)
    if (!(await userRow(anna.email))) throw new Error(`control: a link ${why} deleted her account`)
    if (!words.test(read)) return `with a link ${why} she got ${read.startsWith('raw') ? `a ${read}` : 'a page that does not say so'}`
  }
  const words = await wordsAfter(anna, (await askToDelete(anna)).link)
  if (await userRow(anna.email)) throw new Error('control: a good link did not delete her account')
  return /has been deleted/.test(words) ? null : 'after a good link no page says that her account is gone'
})
