// The rates just returned.
//
// Question 1. A saved shipping price stays chosen only when that rate and
// that price are among the rates the shipping page just returned. A different
// price, a missing rate, another rate at the same grosze, or a price of 0
// is not that offer, and the page then shows no saved choice. The page only
// reads: it never changes or saves the session. No address and an empty basket
// leave before any rates. The page shows every option the carrier returned.
//
// Question 2. A parcel lighter than the carrier's minimum (0.1 kg) goes out at
// 0.1 kg, and a parcel above it goes out as it is. The carrier is stood in for:
// nothing is sent anywhere.
//
// Question 3. The basket's shipping estimate is public, so numbers no real
// basket could send never reach the carrier and the answer is no rate; a
// normal basket still gets the cheapest rate. The carrier is stood in for:
// nothing is sent anywhere.
//
// A PASS line ended as its sentence says. A NO line did not, and the text after
// NO is what actually happened. A NO is a true answer. Do not edit the sentence
// to match the shop.
//
// The prices are written here. 15.5 zloty is 1550 grosze. 9 zloty is 900.
// Nothing here waits, rolls dice, or calls the carrier, the registry, the bank,
// or Sanity. The same run twice gives the same answer.
//
// 0 every line passed. 1 one or more lines are NO. 2 the proof itself broke.
//
// node --experimental-strip-types --import ./tools/alias-loader.mjs --import ./tests/checkout/load.mjs tests/checkout/rates.test.ts

import { getShippingPageData } from '@/features/checkout/queries/getShippingPageData'
import { fetchShippingOptions } from '@/features/shipping/adapters/allekurier/rates'
import { getCheapestShippingRate } from '@/features/shipping/queries/getCheapestShippingRate'

const PARCEL = { _id: 'a', parcel: { length: 10, width: 10, height: 10, weight: 500 } }

function option(rateId, amount) {
  return { provider: 'InPost', servicelevel: { name: 'Locker' }, rateId, amount, currency: 'PLN', estimatedDays: 2 }
}

const INPOST = option('inpost', 15.5)
const DHL = option('dhl', 9)
const DUST = option('dust', 0.004)
const HUGE = option('huge', 1e15)
const BOTH = [INPOST, DHL]
const ALL = [INPOST, DHL, DUST, HUGE]
const OFFERS = [
  { rateId: 'inpost', priceInCents: 1550 },
  { rateId: 'dhl', priceInCents: 900 },
]

function proofBroken(message) {
  const error = new Error(`proof broken: ${message}`)
  error.proofBroken = true
  throw error
}

function listed(offers, code, price) {
  return offers.some((offer) => offer.rateId === code && offer.priceInCents === price)
}

function ruler() {
  if (Math.round(15.5 * 100) !== 1550 || Math.round(9 * 100) !== 900) return 'the written grosze are not the carrier amounts'
  if (!listed(OFFERS, 'inpost', 1550)) return 'the saved rate was not among the written offers'
  if (listed([{ rateId: 'inpost', priceInCents: 900 }], 'inpost', 1550)) return 'a changed price was still the saved rate'
  if (listed([{ rateId: 'dhl', priceInCents: 1550 }], 'inpost', 1550)) return 'another rate was still the saved rate'
  if (listed(OFFERS, 'inpost', 0)) return 'a price of 0 was an offered rate'
  if (listed([], 'inpost', 1550)) return 'an empty rate list contained the saved rate'
  return null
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

let saves = 0

function open(extra) {
  saves = 0
  const row = {
    basket: [{ productId: 'a', quantity: 1 }],
    address: { regionCode: 'PL', postalCode: '00-001', city: 'Krakow' },
    shippingCode: 'inpost',
    shippingCost: 1550,
    shippingMethodName: 'Locker',
    shippingCarrier: 'InPost',
    shippingEstimatedDays: 2,
    ...extra,
  }
  row.save = async () => {
    saves += 1
  }
  return row
}

function ports(row, options, calls) {
  return {
    sessions: { getCheckoutSession: async () => row },
    catalogue: {
      getProductsByIds: async () => {
        calls.products += 1
        return [PARCEL]
      },
    },
    shipping: {
      fetchShippingOptions: async () => {
        calls.rates += 1
        return options
      },
    },
  }
}

function selectionKept(row) {
  return row.shippingCode === 'inpost'
    && row.shippingCost === 1550
    && row.shippingMethodName === 'Locker'
    && row.shippingCarrier === 'InPost'
    && row.shippingEstimatedDays === 2
}

function seen(result) {
  if (result.kind === 'go') return `sent to ${result.url}`
  if (result.kind === 'stop') return `stopped: ${result.error?.message ?? result.error}`
  return 'continued'
}

async function load(extra, options) {
  const row = open(extra)
  const before = JSON.stringify(row)
  const calls = { products: 0, rates: 0 }
  const result = await ask(() => getShippingPageData(ports(row, options, calls)))
  return { row, calls, result, unchanged: JSON.stringify(row) === before }
}

async function shown(extra, options, savedRateId) {
  const { calls, result, unchanged } = await load(extra, options)
  if (result.kind !== 'done' || result.value?.kind !== 'ok') return seen(result)
  if (JSON.stringify(result.value.shippingOptions) !== JSON.stringify(options)) return 'showed different options'
  if (calls.rates !== 1) return `asked the carrier ${calls.rates} times`
  if (saves !== 0) return `saved ${saves} times`
  if (!unchanged) return 'the session was changed'
  if (result.value.savedRateId !== savedRateId) return `showed ${result.value.savedRateId ?? 'no saved choice'}`
  return null
}

const stay = (extra, options) => shown(extra, options, 'inpost')
const drop = (extra, options) => shown(extra, options, undefined)

async function leave(extra, url) {
  const { row, calls, result } = await load(extra, BOTH)
  if (result.kind !== 'go' || result.url !== url) return seen(result)
  if (calls.rates !== 0 || calls.products !== 0) return 'asked the carrier before leaving'
  if (saves !== 0) return 'saved the session'
  if (!selectionKept(row)) return 'the saved rate was dropped'
  return null
}

async function sentWeight(kg) {
  const email = process.env.ALLEKURIER_EMAIL
  const password = process.env.ALLEKURIER_PASSWORD
  const fetchBefore = globalThis.fetch
  const logBefore = console.log
  let body
  process.env.ALLEKURIER_EMAIL = 'proof@example.test'
  process.env.ALLEKURIER_PASSWORD = 'proof'
  globalThis.fetch = async (_url, init) => {
    body = init.body
    return new Response(JSON.stringify({ Response: [] }), { status: 200 })
  }
  console.log = () => {}
  try {
    await fetchShippingOptions({
      fromCountry: 'PL',
      fromZip: '00-001',
      toCountry: 'PL',
      toZip: '02-001',
      packages: [{ weight: kg, width: 10, height: 10, length: 10 }],
    })
    return Number(body.get('Packages[0][weight]'))
  } finally {
    globalThis.fetch = fetchBefore
    console.log = logBefore
    if (email === undefined) delete process.env.ALLEKURIER_EMAIL
    else process.env.ALLEKURIER_EMAIL = email
    if (password === undefined) delete process.env.ALLEKURIER_PASSWORD
    else process.env.ALLEKURIER_PASSWORD = password
  }
}

const PLAIN_PARCEL = { length: 10, width: 10, height: 10, weight: 500 }

function carrier() {
  const calls = []
  return {
    calls,
    port: {
      fetchShippingOptions: async (input) => {
        calls.push(input)
        return [option('cheap', 9), option('dear', 15.5)]
      },
    },
  }
}

async function askRate(parcelData) {
  const stand = carrier()
  const answer = await getCheapestShippingRate({ shipping: stand.port }, { parcelData, countryCode: 'PL' })
  return { answer, calls: stand.calls.length }
}

function refused(parcelData) {
  return async () => {
    const { answer, calls } = await askRate(parcelData)
    if (answer === null && calls === 0) return null
    return `got ${JSON.stringify(answer)} and asked the carrier ${calls} times`
  }
}

const groups = [
  {
    question: 'A saved shipping price stays chosen only when it is one of the rates just returned.',
    cases: [
      ['The same offered rate keeps the saved choice', () => stay({}, BOTH)],
      ['The page shows every option the carrier returned', () => stay({}, ALL)],
      ['A new price for that rate drops the saved choice', () => drop({}, [option('inpost', 9)])],
      ['A missing rate drops the saved choice', () => drop({}, [DHL])],
      ['Another rate at the same grosze drops the saved choice', () => drop({}, [option('dhl', 15.5)])],
      ['A price of 0 is dropped', () => drop({ shippingCost: 0 }, BOTH)],
      ['A different currency drops the saved choice', () => drop({}, [{ ...INPOST, currency: 'EUR' }])],
      ['No saved price stays unsaved', () => drop({
        shippingCode: undefined,
        shippingCost: undefined,
        shippingMethodName: undefined,
        shippingCarrier: undefined,
        shippingEstimatedDays: undefined,
      }, BOTH)],
      ['No address keeps the saved price', () => leave({ address: undefined }, '/checkout/address')],
      ['An empty basket keeps the saved price', () => leave({ basket: [] }, '/basket')],
    ],
  },
  {
    question: 'A parcel lighter than the carrier\'s minimum goes to the carrier at the minimum weight, and a heavier parcel goes as it is.',
    cases: [
      ['A parcel of 0.02 kg is sent to the carrier as 0.1 kg.', async () => {
        const sent = await sentWeight(0.02)
        return sent === 0.1 ? null : `the carrier got ${sent} kg`
      }],
      ['A parcel of 2.5 kg is sent to the carrier as 2.5 kg.', async () => {
        const sent = await sentWeight(2.5)
        return sent === 2.5 ? null : `the carrier got ${sent} kg`
      }],
    ],
  },
  {
    question: 'The basket\'s shipping estimate refuses a parcel list no real basket could send before it calls the carrier, and gives a normal basket the cheapest rate.',
    cases: [
      ['One parcel of 1000 tonnes never reaches the carrier.', refused([{ ...PLAIN_PARCEL, weight: 1e9 }])],
      ['One parcel with a side of 100 kilometres never reaches the carrier.', refused([{ ...PLAIN_PARCEL, length: 1e7 }])],
      ['A weight sent as text never reaches the carrier.', refused([{ ...PLAIN_PARCEL, weight: '500' }])],
      ['A negative weight never reaches the carrier.', refused([{ ...PLAIN_PARCEL, weight: -5 }])],
      ['Fifty-one parcels never reach the carrier.', refused(Array.from({ length: 51 }, () => PLAIN_PARCEL))],
      ['An empty parcel list never reaches the carrier.', refused([])],
      ['A normal basket reaches the carrier once and gets the cheapest rate.', async () => {
        const { answer, calls } = await askRate([PLAIN_PARCEL])
        if (calls !== 1) return `the carrier was asked ${calls} times`
        if (answer?.rateId !== 'cheap') return `got ${JSON.stringify(answer)}`
        return null
      }],
    ],
  },
]

function brokenFinding(error) {
  if (error?.proofBroken) return error.message
  return `proof broken: ${error?.message ?? error}`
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
  const broken = ruler()
  if (broken) {
    console.log(`proof broken: ${broken}`)
    return 2
  }
  console.log('A changed rate is not the saved price, and leaving early asks no carrier.')
  if (groups.some((group) => group.cases.length === 0)) {
    console.log('proof broken: a question has no cases')
    return 2
  }
  const results = []
  let broke = false
  for (const group of groups) {
    for (const [name, run] of group.cases) {
      try {
        const finding = await quietly(run)
        results.push({ question: group.question, name, finding })
      } catch (error) {
        broke = true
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
  if (broke) {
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
