// Is Anna told by email when her password or email is changed, or two-factor is
// turned off?
//
// Cannot lie: Each change is made on its own and must bring exactly one more
// email to the address the account has now; a refused change brings none.

import { prove, customer, askForReset, resetWith, turnOnTwoFactor, linkFor } from './shop.test.ts'
import { mailsTo } from './stand-ins/email.mjs'
import { afterDone } from './stand-ins/next-server.mjs'

prove('Is Anna told by email when her password or email is changed, or two-factor is turned off?', 'yes', async () => {
  const anna = await customer('anna')
  const told = async () => {
    await afterDone()
    return mailsTo('anna@example.com').filter((mail) => /account was changed/.test(mail.subject)).length
  }
  const change = (currentPassword, newPassword) => anna.send('/change-password', { body: { currentPassword, newPassword, revokeOtherSessions: true } })
  const { problem } = await turnOnTwoFactor(anna)
  if (problem) throw new Error(`control: ${problem}`)
  await change('not-her-password', 'anna-password-2')
  if (await told()) throw new Error('control: a refused change was announced')
  const changes = {
    'two-factor was turned off': () => anna.send('/two-factor/disable', { body: { password: anna.password } }),
    'her password was changed': () => change(anna.password, 'anna-password-2'),
    'another email was asked for': () => anna.send('/change-email', { body: { newEmail: 'anna-new@example.com', callbackURL: '/account' } }),
    'her password was reset': async () => {
      await askForReset(anna, anna.email)
      return resetWith(anna, linkFor(anna.email, 'Reset'), 'anna-password-3')
    },
  }
  for (const [what, make] of Object.entries(changes)) {
    const before = await told()
    const { status } = await make()
    if (status !== 200) throw new Error(`control: when ${what}, the shop answered ${status}`)
    const more = (await told()) - before
    if (more !== 1) return `when ${what}, ${more || 'no'} email told her`
  }
  return null
})
