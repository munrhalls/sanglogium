// If someone signs up with Anna's email, does Anna get an email saying she
// already has an account?
//
// Cannot lie: A sign-up with an unused email sends no such email.

import { prove, customer, Browser } from './shop.test.ts'
import { outbox } from './stand-ins/email.mjs'
import { afterDone } from './stand-ins/next-server.mjs'

prove('If someone signs up with Anna\'s email, does Anna get an email saying she already has an account?', 'yes', async () => {
  const anna = await customer('anna')
  const signUpAs = async (email) => {
    await new Browser('sam').send('/sign-up/email', { body: { name: 'Sam', email, password: 'sam-password-1' } })
    await afterDone()
    return outbox.mails.filter((mail) => /already have an account/.test(mail.subject)).map((mail) => mail.to)
  }
  if ((await signUpAs('nobody@example.com')).length) throw new Error('control: an unused email was told it has an account')
  const told = await signUpAs(anna.email)
  return told.length === 1 && told[0] === anna.email ? null : 'nothing reached her'
})
