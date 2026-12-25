// If the email service refuses an email, does the shop notice, without naming
// the address or the link in what it logs?
//
// Cannot lie: The shop's real sending code talks to a stand-in email service that
// refuses once and then accepts the same email.

import { prove } from './shop.test.ts'
import { answerNetwork } from './stand-ins/world.mjs'

prove('If the email service refuses an email, does the shop notice, without naming the address or the link in what it logs?', 'yes', async () => {
  let refuse = true
  answerNetwork((url) => url.startsWith('https://api.resend.com/'), async () => refuse
    ? Response.json({ statusCode: 403, name: 'validation_error', message: 'anna@example.com may not be written to' }, { status: 403 })
    : Response.json({ id: 'sent' }))
  process.env.RESEND_API_KEY = 'stand-in'
  // With its .ts ending this is the shop's own file; without it the stand-in outbox would answer.
  const { sendEmail } = await import('@/platform/email/send.ts')
  const send = () => sendEmail({ type: 'Password Reset', to: 'anna@example.com', devLabel: 'https://shop.example/reset-password?token=key', subject: 'Reset', html: '<a href="https://shop.example/reset-password?token=key">Reset</a>' })
    .then(() => null, (error) => String(error?.message ?? error))
  const said = await send()
  if (said === null) return 'a refused email passed as sent'
  if (/anna@example|token=/.test(said)) return `it logs "${said}"`
  refuse = false
  const later = await send()
  if (later !== null) throw new Error(`control: an accepted email failed (${later})`)
  return null
})
