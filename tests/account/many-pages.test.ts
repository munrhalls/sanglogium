// If Anna opens 30 pages in one minute, does the shop still know on each that
// she is signed in?
//
// Cannot lie: The shop's limits are on: the same shop stops someone who guesses
// passwords.

import { prove, customer, Browser } from './shop.test.ts'

prove('If Anna opens 30 pages in one minute, does the shop still know on each that she is signed in?', 'yes', async () => {
  const anna = await customer('anna')
  const tom = new Browser('tom')
  let last
  for (let guess = 1; guess <= 6; guess += 1) last = await tom.send('/sign-in/email', { body: { email: anna.email, password: `guess-number-${guess}` } })
  if (last.status !== 429) throw new Error('control: the limits are off in this shop')
  for (let page = 1; page <= 30; page += 1) {
    const { status, json } = await anna.send('/get-session', { method: 'GET', origin: null })
    if (!json?.session) return `on page ${page} it answered ${status} and showed her as signed out`
  }
  return null
})
