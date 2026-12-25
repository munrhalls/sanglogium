// Whenever Anna opens a link that changes her email, does the page say truly
// whether her email changed?
//
// Cannot lie: What the page says is held against the email her account has in the
// sign-in database at that moment. Each kind of click must bring about its own case.

import { prove, customer, linkFor, openVerifyLink, showAccount, userRow, SHOP } from './shop.test.ts'
import { outage } from './stand-ins/checkout.mjs'
import { clock, minutes } from './stand-ins/world.mjs'

prove('Whenever Anna opens a link that changes her email, does the page say truly whether her email changed?', 'yes', async () => {
  const anna = await customer('anna')
  const linkTo = async (newEmail) => {
    await anna.signIn()
    await anna.send('/change-email', { body: { newEmail, callbackURL: '/account?emailChanged=true' } })
    return linkFor(newEmail, 'Verify')
  }
  const late = await linkTo('anna-late@example.com')
  clock.forward(minutes(61))
  const taken = await linkTo('cara@example.com')
  await customer('cara')
  const link = await linkTo('anna-new@example.com')
  const clicks = [
    ['that is too old', late, false],
    ['to an address that now has its own account', taken, false],
    ['while the checkout\'s database is down', link, false, true],
    ['', link, true],
    ['a second time', link, true],
  ]
  for (const [how, which, changes, down = false] of clicks) {
    outage.moves = down
    const { status, location } = await openVerifyLink(anna, which)
    outage.moves = false
    const changed = (await userRow('anna-new@example.com'))?.id === anna.userId
    if (changed !== changes) throw new Error(`control: a link opened ${how} ${changed ? 'changed' : 'did not change'} her email`)
    if (status !== 302) return `a link opened ${how} brought a raw error ${status}`
    const to = new URL(location, SHOP)
    const page = await showAccount(anna, to.pathname + to.search)
    const words = page.text()
    page.close()
    const said = /has been updated/.test(words) ? true : /stays as it was|was not changed/.test(words) ? false : null
    if (said !== changed) return `after a link opened ${how} the page ${said === null ? 'said nothing' : `said her email ${said ? 'changed' : 'did not change'}`}`
  }
  return null
})
