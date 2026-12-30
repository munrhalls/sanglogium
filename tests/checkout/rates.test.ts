// The rates just returned.
//
// Question 1. A saved shipping price stays chosen only when that rate and
// that price are among the rates the shipping page just returned. A different
// price, a missing rate, another rate at the same grosze, or a price of 0
// is not that offer, and the page then shows no saved choice. The page only
// reads: it never changes or saves the session. No address and an empty basket
// leave before any rates. The page shows every option the carrier returned.
// A carrier that does not answer is an error with a sentence, not an empty list.
// More than 50 units in one line are refused before the carrier is asked.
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
// Question 4. Only a service that brings the parcel to the typed address is
// offered, and an outage is told apart from no service, because the shop never
// asks which locker.
//
// Question 5. Several units are quoted as boxes that hold them all, by one rule
// for the basket and the checkout.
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
import { calculatePackages } from '@/features/shipping'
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

// The real adapter, with the carrier stood in for. `reply` is what the carrier answers.
async function withCarrier(reply, input = {}) {
  const email = process.env.ALLEKURIER_EMAIL
  const password = process.env.ALLEKURIER_PASSWORD
  const fetchBefore = globalThis.fetch
  let body
  process.env.ALLEKURIER_EMAIL = 'proof@example.test'
  process.env.ALLEKURIER_PASSWORD = 'proof'
  globalThis.fetch = async (_url, init) => {
    body = init.body
    return reply()
  }
  try {
    const options = await fetchShippingOptions({
      fromCountry: 'PL',
      fromZip: '00-001',
      toCountry: 'PL',
      toZip: '02-001',
      packages: [{ weight: 0.5, width: 10, height: 10, length: 10 }],
      ...input,
    })
    return { options, body }
  } catch (error) {
    return { error, body }
  } finally {
    globalThis.fetch = fetchBefore
    if (email === undefined) delete process.env.ALLEKURIER_EMAIL
    else process.env.ALLEKURIER_EMAIL = email
    if (password === undefined) delete process.env.ALLEKURIER_PASSWORD
    else process.env.ALLEKURIER_PASSWORD = password
  }
}

const answers = (value, status = 200) => () => new Response(typeof value === 'string' ? value : JSON.stringify(value), { status })

async function sentWeight(kg) {
  const { body } = await withCarrier(answers({ Error: [], Response: [] }), { packages: [{ weight: kg, width: 10, height: 10, length: 10 }] })
  return Number(body.get('Packages[0][weight]'))
}

const PLAIN_PARCEL = { length: 10, width: 10, height: 10, weight: 500 }

// What AlleKurier answers, in its own shape. Names are made up; codes are the carrier's.
const service = (carrier, code, gross, days = '1') => ({
  Order: { net: 1, gross },
  Carrier: { code: carrier, name: `${carrier} name` },
  Service: { code, name: `${code} name` },
  Time: { days, description: '' },
})
const CARRIER_LIST = [
  service('orlen', 'paczkawruchu', 15.9, '1-2'),
  service('inpost', 'paczkomat', 18.5),
  service('ups', 'upsaccesspointtoaccesspoint', 38.9),
  service('dpd', 'dpdclassic', 26.62, '1-2'),
  service('ups', 'upsaccesspointtodoor', 51.2),
  service('fedex', 'fedex', 0),
  service('dhl', 'dhlstandard', undefined),
  service('acme', 'brandnew', 12),
]

const offeredIds = async () => {
  const { options, error } = await withCarrier(answers({ Error: [], Response: CARRIER_LIST }))
  if (error) throw error
  return options.map((o) => o.rateId)
}

const lacks = (...ids) => async () => {
  const got = (await offeredIds()).filter((id) => ids.includes(id))
  return got.length === 0 ? null : `offered ${got.join(', ')}`
}

const outage = (reply) => async () => {
  const { options, error } = await withCarrier(reply)
  return error ? null : `answered a list of ${options.length}`
}

const HEADPHONES = { _id: 'h', parcel: { length: 25, width: 20, height: 15, weight: 500 } }
const STREAMER = { _id: 's', parcel: { length: 40, width: 30, height: 15, weight: 4500 } }
const CABLE = { _id: 'c', parcel: { length: 10, width: 10, height: 5, weight: 100 } }
const AMP = { _id: 'm', parcel: { length: 10, width: 10, height: 10, weight: 9000 } }
const FLAT = { _id: 'f', parcel: { length: 10, width: 10, height: 0, weight: 500 } }
const boxes = (...lines) => calculatePackages(lines.map(([productId, quantity]) => ({ productId, quantity })), [HEADPHONES, STREAMER, CABLE, AMP, FLAT])
const same = (got, want) => (JSON.stringify(got.map((b) => [b.weight, b.length, b.width, b.height])) === JSON.stringify(want) ? null : `got ${JSON.stringify(got)}`)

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
  const answer = await getCheapestShippingRate({ shipping: stand.port }, { parcelData })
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
      ['A carrier that does not answer is shown as an error with a sentence, not as an empty list', async () => {
        const row = open({})
        const broken = { ...ports(row, BOTH, { products: 0, rates: 0 }), shipping: { fetchShippingOptions: async () => { throw new Error('no answer') } } }
        const result = await ask(() => getShippingPageData(broken))
        if (result.kind !== 'done' || result.value?.kind !== 'error') return seen(result)
        return typeof result.value.error === 'string' && result.value.error !== '' && result.value.error !== 'no answer' ? null : `said ${JSON.stringify(result.value.error)}`
      }],
      ['Six units in two lines are refused before looking up products or rates', async () => {
        const basket = [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 3 }]
        const { calls, result } = await load({ basket }, BOTH)
        if (calls.products || calls.rates) return 'requested a quote'
        return result.kind === 'done' && result.value?.kind === 'error' ? null : seen(result)
      }],
      ['Fifty-one units in one line are refused before the carrier is asked', async () => {
        const { calls, result } = await load({ basket: [{ productId: 'a', quantity: 51 }] }, BOTH)
        if (calls.rates !== 0) return 'asked the carrier'
        return result.kind === 'done' && result.value?.kind === 'error' ? null : seen(result)
      }],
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
      ['A carrier that does not answer gives no rate.', async () => {
        const silent = { fetchShippingOptions: async () => { throw new Error('no answer') } }
        const result = await ask(() => getCheapestShippingRate({ shipping: silent }, { parcelData: [PLAIN_PARCEL] }))
        return result.kind === 'done' && result.value === null ? null : seen(result)
      }],
    ],
  },
  {
    question: 'Only a service that brings the parcel to the typed address is offered, and an outage is not an empty list.',
    cases: [
      ['Lockers and pickup points are not offered.', lacks('orlen_paczkawruchu', 'inpost_paczkomat', 'ups_upsaccesspointtoaccesspoint')],
      ['A service the shop does not know is not offered.', lacks('acme_brandnew')],
      ['A service without a price is not offered.', lacks('fedex_fedex', 'dhl_dhlstandard')],
      ['A courier is offered with its price, its names and its later day.', async () => {
        const { options } = await withCarrier(answers({ Error: [], Response: CARRIER_LIST }))
        const got = options?.find((o) => o.rateId === 'dpd_dpdclassic')
        const want = { provider: 'dpd name', servicelevel: { name: 'dpdclassic name' }, rateId: 'dpd_dpdclassic', amount: 26.62, currency: 'PLN', estimatedDays: 2 }
        return JSON.stringify(got) === JSON.stringify(want) ? null : `got ${JSON.stringify(got)}`
      }],
      ['Access point to door is offered.', async () => ((await offeredIds()).includes('ups_upsaccesspointtodoor') ? null : 'not offered')],
      ['No service at all is an empty list.', async () => {
        const { options, error } = await withCarrier(answers({ Error: [], Response: [] }))
        return options?.length === 0 ? null : `got ${error?.message ?? JSON.stringify(options)}`
      }],
      ['An HTTP error is an outage.', outage(answers({ Error: [], Response: [] }, 500))],
      ['An answer that is not JSON is an outage.', outage(answers('<html>sorry</html>'))],
      ['An answer without a list of services is an outage.', outage(answers({ Error: [] }))],
      ['An answer carrying the carrier\'s errors is an outage.', outage(answers({ Error: { 401: 'made-up fault' }, Response: [] }))],
      ['No answer at all is an outage.', outage(() => { throw new Error('connection lost') })],
    ],
  },
  {
    question: 'Several units are quoted as boxes that hold them all, by one rule for the basket and the checkout.',
    cases: [
      ['One pair of headphones is one box of its own size.', async () => same(boxes(['h', 1]), [[0.5, 25, 20, 15]])],
      ['Three pairs are one box three times as high.', async () => same(boxes(['h', 3]), [[1.5, 25, 20, 45]])],
      ['Fifty small units are one box with no side over 120 cm, the longest a courier takes at the normal price.', async () => {
        const got = boxes(['c', 50])
        const [b] = got
        if (got.length === 1 && b.weight === 5 && Math.max(b.length, b.width, b.height) <= 120 && b.length * b.width * b.height >= 50 * 500) return null
        return `got ${JSON.stringify(got)}`
      }],
      ['Six streamers, 27 kg, are two boxes and nothing is lost.', async () => {
        const got = boxes(['s', 6])
        const kg = got.reduce((sum, b) => sum + b.weight, 0)
        const cm3 = got.reduce((sum, b) => sum + b.length * b.width * b.height, 0)
        if (got.length === 2 && kg === 27 && cm3 >= 6 * 18000 && got.every((b) => b.weight <= 25 && b.length * b.width * b.height <= 99000)) return null
        return `got ${JSON.stringify(got)}`
      }],
      ['Weight alone starts a second box: three units of 9 kg.', async () => same(boxes(['m', 3]), [[18, 10, 10, 20], [9, 10, 10, 10]])],
      ['Volume alone starts a second box: fourteen pairs of headphones.', async () => same(boxes(['h', 14]), [[6.5, 40, 25, 98], [0.5, 25, 20, 15]])],
      ['A product without parcel data is packed as a typical headphone box.', async () => same(boxes(['unknown', 1]), [[0.5, 25, 20, 15]])],
      ['A product with a height of 0 is packed as a typical headphone box.', async () => same(boxes(['f', 1]), [[0.5, 25, 20, 15]])],
      ['Units split over two lines give the same boxes.', async () => (JSON.stringify(boxes(['s', 2], ['s', 4])) === JSON.stringify(boxes(['s', 6])) ? null : `got ${JSON.stringify(boxes(['s', 2], ['s', 4]))}`)],
      ['The basket\'s estimate asks the carrier for the same boxes as the checkout.', async () => {
        const asked = []
        const port = { fetchShippingOptions: async (input) => { asked.push(input.packages); return [option('cheap', 9)] } }
        await getCheapestShippingRate({ shipping: port }, { parcelData: Array(6).fill(STREAMER.parcel) })
        return JSON.stringify(asked[0]) === JSON.stringify(boxes(['s', 6])) ? null : `asked for ${JSON.stringify(asked[0])}`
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
