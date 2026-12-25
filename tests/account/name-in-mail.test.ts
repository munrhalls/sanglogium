// Can someone who signs up with Anna's email put their own words into an email
// the shop sends her?
//
// Cannot lie: The shop really keeps the typed name, and every kind of email it
// can make the shop send is read.

import { prove, Browser, linkFor, openVerifyLink, askForReset, askToDelete, turnOnTwoFactor, userRow } from './shop.test.ts'
import { outbox } from './stand-ins/email.mjs'
import { afterDone } from './stand-ins/next-server.mjs'

prove('Can someone who signs up with Anna\'s email put their own words into an email the shop sends her?', 'no', async () => {
  const name = 'You won a prize at https://evil.example'
  const sam = Object.assign(new Browser('sam'), { email: 'anna@example.com', password: 'sam-password-1' })
  const signUp = () => new Browser('sam-again').send('/sign-up/email', { body: { name, email: sam.email, password: sam.password } })
  await signUp()
  await openVerifyLink(sam, linkFor(sam.email, 'Verify'))
  await sam.signIn()
  if ((await userRow(sam.email))?.name !== name) throw new Error('control: the shop did not keep the typed name')
  await signUp()
  await askForReset(sam, sam.email)
  await turnOnTwoFactor(sam)
  await sam.send('/two-factor/disable', { body: { password: sam.password } })
  await sam.send('/change-email', { body: { newEmail: 'anna-new@example.com', callbackURL: '/account' } })
  await askToDelete(sam)
  await afterDone()
  const kinds = new Set(outbox.mails.map((mail) => mail.type))
  if (kinds.size < 3) throw new Error(`control: only ${kinds.size} kinds of email went out`)
  const carrying = outbox.mails.find((mail) => /prize|evil\.example/.test(mail.subject + mail.html))
  return carrying ? `her ${carrying.type} email says "${name}"` : null
})
