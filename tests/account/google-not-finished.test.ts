// If Google sends Anna back without signing her in, does the shop's sign-in page
// tell her?
//
// Cannot lie: Each time she starts with the button on the real sign-in page. A
// Google sign-in that is finished gets in, in the same run.

import { prove, Browser, showSignIn, withGoogle, SHOP } from './shop.test.ts'
import { clock, minutes } from './stand-ins/world.mjs'

prove('If Google sends Anna back without signing her in, does the shop\'s sign-in page tell her?', 'yes', async () => {
  const anna = new Browser('anna')
  const cases = {
    'she cancelled at Google': (state) => ({ error: 'access_denied', state }),
    'she took 11 minutes at Google': (state) => { clock.forward(minutes(11)); return { code: 'stand-in-code', state } },
    'her browser lost its place': () => ({ code: 'stand-in-code', state: 'unknown' }),
  }
  for (const [what, answer] of Object.entries(cases)) {
    const start = await showSignIn(anna)
    await start.click('Sign in with Google')
    start.close()
    if (!start.went[0]?.startsWith('https://accounts.google.com/')) throw new Error('control: the button did not lead to Google')
    const state = new URL(start.went[0]).searchParams.get('state')
    const { location } = await anna.send('/callback/google', { method: 'GET', origin: null, query: answer(state) })
    const to = new URL(location ?? '/no-page', SHOP)
    if (to.pathname !== '/sign-in') return `when ${what}, she landed on ${to.pathname}`
    const page = await showSignIn(anna, to.pathname + to.search)
    const words = page.text()
    page.close()
    if (!/Google sign-in was not finished/.test(words)) return `when ${what}, the page did not say so`
  }
  if (await anna.session()) throw new Error('control: one of these signed her in')
  await withGoogle(anna, { sub: 'google-anna', email: 'anna@example.com' })
  if (!(await anna.session())) throw new Error('control: a finished Google sign-in did not get in')
  return null
})
