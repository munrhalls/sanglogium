// After Anna resets her password or signs out everywhere, does Tom's copy of
// her session stop opening her account at once?
//
// Cannot lie: Tom's copy opens Anna's orders a moment before; the proof asks
// again right after, with no clock change. The second reset happens while the
// email service refuses every email.

import { prove, customer, letsIn, Browser, askForReset, resetWith, linkFor } from './shop.test.ts'
import { outbox } from './stand-ins/email.mjs'

prove('After Anna resets her password or signs out everywhere, does Tom\'s copy of her session stop opening her account at once?', 'yes', async () => {
  const anna = await customer('anna')
  for (const refused of [false, true]) {
    await anna.signIn()
    const tom = anna.copyTo('tom')
    if (!(await letsIn(tom, anna.userId))) throw new Error('control: the copied cookie did not open her account')
    const desk = new Browser('anna-laptop')
    await askForReset(desk, anna.email)
    const link = linkFor(anna.email, 'Reset')
    outbox.down = refused
    anna.password = `anna-new-password-${refused ? 3 : 2}`
    const { status } = await resetWith(desk, link, anna.password)
    outbox.down = false
    const afterReset = await letsIn(tom, anna.userId)
    if (afterReset) return `right after her password reset${refused ? ', with the email service down' : ''}, Tom's copy still opened ${afterReset}`
    if (status !== 200) throw new Error(`control: the reset answered ${status}`)
  }
  const ben = await customer('ben')
  const thief = ben.copyTo('tom')
  if (!(await letsIn(thief, ben.userId))) throw new Error('control: the copy of Ben\'s cookie did not open his account')
  const everywhere = await ben.send('/revoke-sessions', { body: {} })
  if (everywhere.status !== 200) throw new Error(`control: signing out everywhere answered ${everywhere.status}`)
  const afterAll = await letsIn(thief, ben.userId)
  return afterAll ? `right after signing out everywhere, the copy still opened ${afterAll}` : null
})
