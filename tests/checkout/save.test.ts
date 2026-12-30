// Saving the step.
//
// Two questions.
//
// The address. An address is saved only when a courier can use it: every field
// filled, Poland, a postal code NN-NNN, a phone of at least 9 digits, and an
// email Stripe accepts. A refused address is not stored, and the shipping choice
// already saved stays. An accepted address is stored, and that old shipping
// choice is cleared.
//
// A refusal is an answer with a reason, never a thrown error, because a
// production build hides a thrown error's text. The address refusal is
// { field, message }; the shipping refusal is { error }.
//
// The shipping price. A price is stored only when it is a positive whole
// number of grosze, and only when that number is one of the rates the action
// has just fetched for this basket and address. The stored price records the
// goods it was quoted for. The carrier amount is in zloty; the stored price is
// Math.round(amount × 100).
//
// A PASS line ended as its sentence says. A NO line did not, and the text after
// NO is what actually happened. A NO is a true answer. Do not edit the sentence
// to match the shop.
//
// The prices are written as numbers. Nothing here waits, rolls dice, or calls
// the registry, the carrier, the bank, or Sanity.
//
// 0 every line passed. 1 one or more lines are NO. 2 the proof itself broke.
//
// node --experimental-strip-types --import ./tools/alias-loader.mjs --import ./tests/checkout/load.mjs --import ./tests/checkout/save-load.mjs tests/checkout/save.test.ts

import { missingTestDetails } from '@/features/checkout/core/rules/testDetails'
import { saveAddressAction } from '@/features/checkout/actions/saveAddressAction'
import { saveShippingAction } from '@/features/checkout/actions/saveShippingAction'
import { beginSession, rateRequests, saveCount, savedSnapshot, scriptRates } from './save-stand.mjs'
import { isDeepStrictEqual } from 'node:util'
import { getCheckoutContact } from '@/features/profile/queries/getCheckoutContact'

const TYPED = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  phone: '+48 600 100 200',
  regionCode: 'PL',
  postalCode: '00-001',
  street: 'Typed',
  streetNumber: '1',
  city: 'Warsaw',
}

const OLD = { ...TYPED, city: 'Gdansk', street: 'Old' }

const REAL = [
  ['Marszałkowska', '10', '00-590', 'Warszawa'],
  ['ul. Złota', '44', '00-120', 'Warszawa'],
  ['Aleje Jerozolimskie', '65/79', '00-697', 'Warszawa'],
  ['Mickiewicza', '30', '30-059', 'Kraków'],
  ['3 Maja', '5a', '40-096', 'Katowice'],
  ['11 Listopada', '60 m. 4', '43-300', 'Bielsko-Biała'],
  ['Zakrzów', '12', '32-003', 'Zakrzów'],
  ['Piotrkowska', '100', '90-004', 'Lodz'],
]

const EMAIL = 'ada@lovelace.invalid'

function legalPrice(price) {
  return Number.isInteger(price) && price >= 1
}

function proofBroken(message) {
  const error = new Error(message)
  error.proofBroken = true
  throw error
}

function isRedirect(error) {
  return typeof error?.digest === 'string' && error.digest.startsWith('NEXT_REDIRECT')
}

function redirectUrl(error) {
  const parts = String(error.digest).split(';')
  const url = parts.slice(2, -2).join(';')
  const status = Number(parts.at(-2))
  if (!url.startsWith('/') || !Number.isInteger(status)) proofBroken(`unreadable redirect: ${error.digest}`)
  return url
}

async function ask(run) {
  try {
    return { kind: 'done', value: await run() }
  } catch (error) {
    if (error?.proofBroken) throw error
    if (isRedirect(error)) return { kind: 'go', url: redirectUrl(error) }
    return { kind: 'stop', error }
  }
}

function seen(result) {
  if (result.kind === 'go') return `sent to ${result.url}`
  if (result.kind === 'stop') return `stopped: ${result.error?.message ?? result.error}`
  if (result.value?.field) return `refused ${result.value.field}: ${result.value.message}`
  if (result.value?.error) return `refused: ${result.value.error}`
  return 'continued'
}

function expectGo(result, url) {
  if (result.kind === 'go' && result.url === url) return ''
  return seen(result)
}

const QUOTED = 'a:1'

function offer(rateId, priceInCents) {
  return { provider: 'InPost', servicelevel: { name: 'Locker' }, rateId, amount: priceInCents / 100, currency: 'PLN', estimatedDays: 2 }
}

function offering(...options) {
  scriptRates({ kind: 'ok', shippingOptions: options })
}

function shippingCleared(row) {
  return row.shippingCode === undefined
    && row.shippingCost === undefined
    && row.shippingMethodName === undefined
    && row.shippingCarrier === undefined
    && row.shippingEstimatedDays === undefined
    && row.shippingFor === undefined
}

function keptOldShipping(row) {
  return row.shippingCost === 500 && row.shippingCode === 'old' && row.shippingEstimatedDays === 2
}

function rulingsHold() {
  if (Math.round(15.5 * 100) !== 1550 || Math.round(9 * 100) !== 900) return 'the offered grosze were not the written numbers'
  if (Math.round(0.004 * 100) >= 1) return 'a fraction of a grosz was called a price'
  if (Number.isSafeInteger(Math.round(1e15 * 100))) return 'an unsafe grosz total was called safe'
  if (!legalPrice(1) || !legalPrice(500)) return 'a whole grosz price was refused on paper'
  for (const price of [0, -1, 1.5, Number.NaN]) {
    if (legalPrice(price)) return `${price} was called a price`
  }
  if (expectGo({ kind: 'go', url: '/basket' }, '/checkout/shipping') === '') return 'the wrong step was called a pass'
  if (expectGo({ kind: 'stop', error: new Error('Invalid shipping price') }, '/checkout/payment') === '') return 'a refusal was called payment'
  const cleared = { shippingCode: undefined, shippingCost: undefined, shippingMethodName: undefined, shippingCarrier: undefined, shippingEstimatedDays: undefined, shippingFor: undefined }
  const kept = { shippingCode: 'old', shippingCost: 500, shippingEstimatedDays: 2, shippingFor: QUOTED }
  if (shippingCleared(cleared) !== true) return 'cleared shipping was not recognised'
  if (shippingCleared(kept) === true) return 'old shipping was called cleared'
  if (keptOldShipping(kept) !== true) return 'the old price was not recognised'
  if (keptOldShipping(cleared) === true) return 'cleared shipping was called the old price'
  return ''
}

const addressQuestion = 'An address is saved only when a courier can use it, and the old shipping choice is then cleared.'
const priceQuestion = 'A shipping price is saved only when it is one of the rates just offered.'

async function savedAs(typed, stored) {
  beginSession({ address: OLD, shippingFor: QUOTED })
  const result = await ask(() => saveAddressAction(typed, EMAIL))
  const finding = expectGo(result, '/checkout/shipping')
  if (finding) return finding
  if (saveCount() !== 1) return `saved ${saveCount()} times`
  const saved = savedSnapshot()
  const keys = Object.keys(TYPED).sort().join()
  if (Object.keys(saved?.address ?? {}).filter((key) => saved.address[key] !== undefined).sort().join() !== keys) return `stored the fields ${Object.keys(saved?.address ?? {}).join()}`
  for (const key of Object.keys(TYPED)) {
    if (saved.address[key] !== stored[key]) return `${key} was stored as ${JSON.stringify(saved.address[key])}`
  }
  if (saved.email !== EMAIL) return `stored the email ${saved.email}`
  if (!shippingCleared(saved)) return saved.shippingFor ? 'the quoted goods were kept' : `shipping stayed ${saved.shippingCost}`
  return ''
}

function refused(field, change, email = EMAIL) {
  return async () => {
    const row = beginSession({ address: OLD, shippingFor: QUOTED })
    const result = await ask(() => saveAddressAction({ ...TYPED, ...change }, email))
    if (saveCount() !== 0) return 'saved the session'
    if (result.kind !== 'done' || result.value?.field !== field) return seen(result)
    if (typeof result.value.message !== 'string' || result.value.message === '') return 'gave no reason'
    if (row.address?.city !== 'Gdansk') return `address became ${row.address?.city ?? 'nothing'}`
    if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
    if (row.shippingFor !== QUOTED) return 'the quoted goods were dropped'
    return ''
  }
}

const addressCases = [
  ['The demo address passes checkout validation and reaches shipping', async () => {
    const data = new FormData()
    data.set('regionCode', 'PL')
    for (const [key, value] of missingTestDetails(data)) data.set(key, value)
    const { email, ...address } = Object.fromEntries(data)
    beginSession({ address: OLD })
    const finding = expectGo(await ask(() => saveAddressAction(address, email)), '/checkout/shipping')
    if (finding) return finding
    const saved = savedSnapshot()
    if (!isDeepStrictEqual(saved?.address, address) || saved?.email !== email) return 'demo details changed'
    return shippingCleared(saved) ? '' : 'kept a stale quote'
  }],
  ['A partial address and an existing email survive the demo shortcut', () => {
    const data = new FormData()
    data.set('email', EMAIL)
    data.set('city', 'Kraków')
    const names = missingTestDetails(data).map(([name]) => name).sort()
    return isDeepStrictEqual(names, ['firstName', 'lastName', 'phone']) ? '' : 'mixed test and buyer details'
  }],
  ['An empty basket does not save an address', async () => {
    const row = beginSession({ basket: [] })
    const finding = expectGo(await ask(() => saveAddressAction(TYPED, EMAIL)), '/basket')
    if (finding) return finding
    if (saveCount() !== 0) return 'saved the session'
    if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
    return ''
  }],
  ['A missing basket does not save an address', async () => {
    beginSession({ basket: undefined })
    const finding = expectGo(await ask(() => saveAddressAction(TYPED, EMAIL)), '/basket')
    if (finding) return finding
    if (saveCount() !== 0) return 'saved the session'
    return ''
  }],
  ['Eight real addresses are saved exactly as typed, and the old shipping choice is cleared', async () => {
    for (const [street, streetNumber, postalCode, city] of REAL) {
      const typed = { ...TYPED, street, streetNumber, postalCode, city }
      const finding = await savedAs(typed, typed)
      if (finding) return `${street} ${streetNumber}, ${city}: ${finding}`
    }
    return ''
  }],
  ['A postal code typed without its dash is stored with it', () => savedAs({ ...TYPED, postalCode: '00001' }, { ...TYPED, postalCode: '00-001' })],
  ['A postal code typed with a space is stored with a dash', () => savedAs({ ...TYPED, postalCode: '00 001' }, { ...TYPED, postalCode: '00-001' })],
  ['Spare spaces are not stored', () => savedAs({ ...TYPED, firstName: '  Ada ', street: 'Nowy   Świat' }, { ...TYPED, firstName: 'Ada', street: 'Nowy Świat' })],
  ['A field the form does not have is not stored', () => savedAs({ ...TYPED, note: 'forged' }, TYPED)],
  ['A phone number without a country code is saved', () => savedAs({ ...TYPED, phone: '600-100-200' }, { ...TYPED, phone: '600-100-200' })],
  ['The postal code "abc" is refused', refused('postalCode', { postalCode: 'abc' })],
  ['The postal code "1234" is refused', refused('postalCode', { postalCode: '1234' })],
  ['The postal code "123456" is refused', refused('postalCode', { postalCode: '123456' })],
  ['The phone number "abc" is refused', refused('phone', { phone: 'abc' })],
  ['The phone number "12345" is refused', refused('phone', { phone: '12345' })],
  ['An address in Germany is refused', refused('regionCode', { regionCode: 'DE' })],
  ['A first name of spaces is refused', refused('firstName', { firstName: '   ' })],
  ['A street that was not sent is refused', refused('street', { street: undefined })],
  ['A city of 101 characters is refused', refused('city', { city: 'x'.repeat(101) })],
  ['An empty email is refused', refused('email', {}, '')],
  ['The email "anna@b", which Stripe refuses, is refused', refused('email', {}, 'anna@b')],
  ['An email with a space inside is refused', refused('email', {}, 'a b@c.pl')],
  ['An email of 255 characters is refused', refused('email', {}, `${'a'.repeat(243)}@example.com`)],
  ['An address too long for the payment is refused', refused('street', { street: '"'.repeat(100), streetNumber: '"'.repeat(100), city: '"'.repeat(100) })],
]

const priceCases = [
  ['An empty basket does not save a shipping price', async () => {
    const row = beginSession({ basket: [], address: OLD })
    const result = await ask(() => saveShippingAction('inpost', 500))
    const finding = expectGo(result, '/basket')
    if (finding) return finding
    if (saveCount() !== 0) return 'saved the session'
    if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
    return ''
  }],
  ['No address does not save a shipping price', async () => {
    const row = beginSession({ address: undefined })
    const result = await ask(() => saveShippingAction('inpost', 500))
    const finding = expectGo(result, '/checkout/address')
    if (finding) return finding
    if (saveCount() !== 0) return 'saved the session'
    if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
    return ''
  }],
  ['No session does not save a shipping price', async () => {
    const row = beginSession({ basket: undefined, address: undefined })
    const result = await ask(() => saveShippingAction('inpost', 500))
    const finding = expectGo(result, '/basket')
    if (finding) return finding
    if (saveCount() !== 0) return 'saved the session'
    if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
    return ''
  }],
  ['A zero shipping price is not saved', () => refusePrice(0)],
  ['A negative shipping price is not saved', () => refusePrice(-1)],
  ['A fractional shipping price is not saved', () => refusePrice(1.5)],
  ['A blank shipping price is not saved', () => refusePrice(Number.NaN)],
  ['One grosz of shipping is saved', () => savePrice(1)],
  ['The chosen shipping price is saved', () => savePrice(500)],
  ['A service name sent by the browser is not stored', async () => {
    beginSession({ address: OLD })
    offering(offer('inpost', 500))
    const finding = expectGo(await ask(() => saveShippingAction('inpost', 500, 'Forged', 'Forged', 99)), '/checkout/payment')
    if (finding) return finding
    const saved = savedSnapshot()
    if (saved?.shippingMethodName !== 'Locker' || saved?.shippingCarrier !== 'InPost' || saved?.shippingEstimatedDays !== 2) return `stored ${saved?.shippingMethodName} by ${saved?.shippingCarrier}, ${saved?.shippingEstimatedDays} days`
    return ''
  }],
  ['The service details come from the fresh quote even with stale browser fields', async () => {
    beginSession({ address: OLD })
    offering({ ...offer('dhl', 900), provider: 'DHL', servicelevel: { name: 'Parcel' }, estimatedDays: 3 })
    const result = await ask(() => saveShippingAction('dhl', 900, 'Old service', 'Old carrier', 1))
    const finding = expectGo(result, '/checkout/payment')
    if (finding) return finding
    const saved = savedSnapshot()
    return saved?.shippingCarrier === 'DHL' && saved.shippingMethodName === 'Parcel' && saved.shippingEstimatedDays === 3
      ? '' : 'saved stale service details'
  }],
  ['The rates are asked for this basket and address, and the price records the goods', quotedGoods],
  ['A price that was not offered is not saved', () => refuseUnlisted('inpost', 1, [offer('inpost', 1550)])],
  ["Another rate's price is not saved", () => refuseUnlisted('dhl', 1550, [offer('inpost', 1550), offer('dhl', 900)])],
  ['Rates that cannot be calculated mean nothing is saved', unquotable],
  ['An empty rate list means nothing is saved', () => refuseUnlisted('inpost', 500, [])],
  ['A EUR amount cannot be saved as PLN', () => refuseUnlisted('inpost', 500, [{ ...offer('inpost', 500), currency: 'EUR' }])],
  ['The other offered price is saved', () => saveOffered('dhl', 900, [offer('inpost', 1550), offer('dhl', 900)])],
]

async function refusePrice(price) {
  const row = beginSession({ address: OLD })
  // The carrier offers this very number, so only the price rule can refuse it.
  offering(offer('inpost', price))
  const result = await ask(() => saveShippingAction('inpost', price))
  if (saveCount() !== 0) return 'saved the session'
  if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
  if (result.kind === 'go' && result.url === '/checkout/payment') return 'sent to payment'
  if (result.kind !== 'done' || typeof result.value?.error !== 'string' || result.value.error === '') return seen(result)
  return ''
}

async function savePrice(price) {
  beginSession({ address: OLD })
  offering(offer('inpost', price))
  const result = await ask(() => saveShippingAction('inpost', price))
  const finding = expectGo(result, '/checkout/payment')
  if (finding) return finding
  if (saveCount() !== 1) return `saved ${saveCount()} times`
  const saved = savedSnapshot()
  if (!saved) return 'nothing was saved'
  if (saved.shippingCost !== price) return `saved ${saved.shippingCost}, the price is ${price}`
  if (saved.shippingCode !== 'inpost' || saved.shippingMethodName !== 'Locker' || saved.shippingCarrier !== 'InPost' || saved.shippingEstimatedDays !== 2) {
    return 'the chosen service was not stored'
  }
  return ''
}

async function refuseUnlisted(code, price, offers) {
  const row = beginSession({ address: OLD })
  offering(...offers)
  const result = await ask(() => saveShippingAction(code, price))
  if (saveCount() !== 0) return 'saved the session'
  if (row.shippingCost !== 500) return `shipping became ${row.shippingCost}`
  if (result.kind === 'go' && result.url === '/checkout/payment') return 'sent to payment'
  if (result.kind !== 'done' || typeof result.value?.error !== 'string' || result.value.error === '') return seen(result)
  return ''
}

async function saveOffered(code, price, offers) {
  beginSession({ address: OLD })
  offering(...offers)
  const result = await ask(() => saveShippingAction(code, price))
  const finding = expectGo(result, '/checkout/payment')
  if (finding) return finding
  const saved = savedSnapshot()
  if (saved?.shippingCost !== price || saved?.shippingCode !== code) return `saved ${saved?.shippingCost ?? 'nothing'}`
  return ''
}

async function quotedGoods() {
  const basket = [{ productId: 'b', quantity: 1 }, { productId: 'a', quantity: 2 }]
  beginSession({ address: OLD, basket })
  offering(offer('inpost', 1550))
  const result = await ask(() => saveShippingAction('inpost', 1550))
  const finding = expectGo(result, '/checkout/payment')
  if (finding) return finding
  const asked = rateRequests()
  if (asked.length !== 1) return `asked for rates ${asked.length} times`
  if (JSON.stringify(asked[0]) !== JSON.stringify({ basket, address: OLD })) return 'asked for other goods or another address'
  const saved = savedSnapshot()
  if (saved?.shippingFor !== 'a:2,b:1') return `recorded ${saved?.shippingFor ?? 'nothing'}`
  return ''
}

async function unquotable() {
  const row = beginSession({ address: OLD })
  scriptRates({ kind: 'error', error: 'no parcel size' })
  const result = await ask(() => saveShippingAction('inpost', 500))
  if (saveCount() !== 0) return 'saved the session'
  if (!keptOldShipping(row)) return `shipping became ${row.shippingCost}`
  if (result.kind !== 'done' || result.value?.error !== 'no parcel size') return seen(result)
  return ''
}

const contactQuestion = 'A signed-in buyer starts the address step from the account, and nothing about the account can stop a purchase.'
const ACCOUNT = { userId: 'user-1', user: { name: 'Ada Maria Lovelace', email: 'account@lovelace.invalid' } }

async function contact({ getSession = async () => ACCOUNT, addresses = [], outage = false }) {
  const asked = []
  const addressBook = {
    getSavedAddresses: async (userId) => {
      asked.push(userId)
      if (outage) throw new Error('made-up outage')
      return addresses
    },
  }
  return { value: await getCheckoutContact({ addressBook }, getSession), asked: asked.join() }
}

function expectContact(got, want) {
  return isDeepStrictEqual(got, want) ? '' : `filled in ${JSON.stringify(got)}`
}

const contactCases = [
  ['The first saved address a courier can use is filled in, with the account\'s email', async () => {
    const abroad = { _key: 'one', ...TYPED, regionCode: 'GB' }
    const usable = { _key: 'two', ...TYPED, city: 'Łódź', postalCode: '90001' }
    const later = { _key: 'three', ...TYPED }
    const { value, asked } = await contact({ addresses: [abroad, usable, later] })
    if (asked !== 'user-1') return `read the addresses of ${asked || 'nobody'}`
    return expectContact(value, { email: 'account@lovelace.invalid', address: { ...TYPED, city: 'Łódź', postalCode: '90-001' } })
  }],
  ['An account without a usable address fills in its name and email', async () => {
    const { value } = await contact({})
    return expectContact(value, { email: 'account@lovelace.invalid', address: { firstName: 'Ada Maria', lastName: 'Lovelace' } })
  }],
  ['A guest gets nothing filled in, and no address book is read', async () => {
    const { value, asked } = await contact({ getSession: async () => null })
    return asked ? `read the addresses of ${asked}` : expectContact(value, null)
  }],
  ['An address book that cannot be read fills in nothing and stops nothing', async () => {
    const { value } = await contact({ outage: true })
    return expectContact(value, null)
  }],
  ['A sign-in that cannot be read fills in nothing and stops nothing', async () => {
    const { value } = await contact({ getSession: async () => { throw new Error('made-up outage') } })
    return expectContact(value, null)
  }],
]

const groups = [
  { question: addressQuestion, cases: addressCases },
  { question: priceQuestion, cases: priceCases },
  { question: contactQuestion, cases: contactCases },
]

function brokenFinding(error) {
  if (error?.proofBroken) return error.message
  return `proof broken: ${error?.stack ?? error}`
}

async function quietly(run) {
  const log = console.log
  const error = console.error
  const warn = console.warn
  console.log = () => {}
  console.error = () => {}
  console.warn = () => {}
  try {
    return await run()
  } finally {
    console.log = log
    console.error = error
    console.warn = warn
  }
}

async function main() {
  if (addressCases.length === 0 || priceCases.length === 0 || contactCases.length === 0) {
    console.log('proof broken: the save list is empty')
    return 2
  }
  const ruler = rulingsHold()
  if (ruler) {
    console.log(`proof broken: ${ruler}`)
    return 2
  }
  console.log('A wrong step is not called a pass, and the old price is not called cleared.')
  const results = []
  let broken = false
  for (const group of groups) {
    for (const item of group.cases) {
      const [name, run] = item
      try {
        const finding = await quietly(run)
        results.push({ question: group.question, name, finding })
      } catch (error) {
        broken = true
        results.push({ question: group.question, name, finding: brokenFinding(error) })
      }
    }
  }
  let current = ''
  for (const result of results) {
    if (result.question !== current) {
      current = result.question
      console.log(current)
    }
    console.log(result.finding ? `  ${result.name}: NO — ${result.finding}` : `  ${result.name}: PASS`)
  }
  if (broken) {
    console.log('proof broken')
    return 2
  }
  const nos = results.filter((result) => result.finding)
  if (nos.length !== 0) {
    console.log(`${nos.length} NO`)
    return 1
  }
  console.log('PASS')
  return 0
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error)
    process.exit(2)
  },
)
