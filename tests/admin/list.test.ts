// The admin list: paid payments that have no order.
//
// Stripe holds 150 paid payments made up for this proof, plus a failed, a
// cancelled and a still-processing one. Sanity holds an order for every paid one
// except the 121st newest, which sits on Stripe's second page. Every payment
// carries a made-up customer's private details. One more paid payment with no
// order was refunded in full, and one in part; Stripe keeps both as succeeded.
// The questions after them ask about the orders and the stock, on made-up orders.

import {
  calls, line, tryImport, firstLine, signInAs, setOwnerList, setStripePayments, setSanityOrders, setStore, setStripeDown,
  privateMarksIn, resetWorld, OWNER, PRIVATE, STRIPE_READS,
} from './standins.mjs'

export const title = 'The payments, the orders and the stock'

const MINUTE = 60_000
const MISSING = 'pi_list_120'

function payment(id: string, status: string, minutesAgo: number, amount: number, refunded = 0) {
  return {
    charge: { id: `ch_${id.slice(3)}`, object: 'charge', refunded: refunded >= amount, amount_refunded: refunded },
    id,
    object: 'payment_intent',
    livemode: id === MISSING,
    status,
    amount,
    currency: 'pln',
    created: Math.floor((Date.now() - minutesAgo * MINUTE) / 1000),
    receipt_email: PRIVATE.email,
    shipping: { name: PRIVATE.name, phone: PRIVATE.phone, address: { line1: `${PRIVATE.street} ${PRIVATE.streetNumber}`, city: PRIVATE.city, postal_code: PRIVATE.postalCode, country: 'PL' } },
    metadata: { email: PRIVATE.email, address: JSON.stringify({ firstName: 'Wren', lastName: 'Halloway', street: PRIVATE.street, city: PRIVATE.city, postalCode: PRIVATE.postalCode, phone: PRIVATE.phone }), basket: 'prod-cedar-oar:1' },
  }
}

export async function ask() {
  resetWorld()
  const paid = Array.from({ length: 150 }, (_, i) => payment(`pi_list_${String(i).padStart(3, '0')}`, 'succeeded', 10 + i * 60, 10_000 + i))
  setStripePayments([
    ...paid,
    payment('pi_list_failed', 'requires_payment_method', 30, 5_000),
    payment('pi_list_canceled', 'canceled', 31, 5_001),
    payment('pi_list_processing', 'processing', 32, 5_002),
    payment('pi_list_refunded', 'succeeded', 33, 7_000, 7_000),
    payment('pi_list_partial', 'succeeded', 34, 8_000, 1_000),
  ])
  setSanityOrders(paid.filter((p) => p.id !== MISSING).map((p) => ({ _type: 'order', paymentIntentId: p.id })))
  setOwnerList(OWNER)
  signInAs({ email: OWNER, emailVerified: true, twoFactorEnabled: true, signedInAt: Date.now() - 5 * MINUTE, providers: ['credential'] })

  const door = await tryImport('@/features/admin/server')
  let rows: unknown = null
  let failure = ''
  if (door.missing) failure = door.missing
  else if (typeof door.mod.getPaymentsWithoutOrder !== 'function') failure = 'the admin door has no getPaymentsWithoutOrder'
  else {
    calls.length = 0
    try {
      rows = await door.mod.getPaymentsWithoutOrder()
    } catch (error) {
      failure = `it broke: ${firstLine(error)}`
    }
  }
  const unknown = calls.filter((call) => call.method === 'unknown question').map((call) => call.query)

  const lines = []
  {
    const id = 'pay-list'
    const question = "Does the admin list show exactly the paid payments that have no order, including ones past Stripe's first page?"
    if (failure) lines.push(line(id, question, false, `It answered no: ${failure}.`))
    else if (unknown.length) lines.push(line(id, question, false, `It answered no: it asked Sanity a question the stand-in does not know: ${unknown[0]}.`))
    else {
      const list = Array.isArray(rows) ? rows as Array<Record<string, unknown>> : []
      const ids = list.map((row) => row.paymentIntentId).filter((id) => id !== 'pi_list_refunded' && id !== 'pi_list_partial')
      const want = paid.find((p) => p.id === MISSING)!
      const row = list.find((r) => r.paymentIntentId === MISSING) ?? {}
      if (ids.length === 1 && ids[0] === MISSING && row.amount === want.amount && row.currency === 'pln' && row.liveMode === true) {
        lines.push(line(id, question, true, `It answered yes: it showed ${MISSING} with its amount, and nothing else.`))
      } else {
        lines.push(line(id, question, false, `It answered no: it showed [${ids.join(', ')}], not [${MISSING}] with amount ${want.amount}.`))
      }
    }
  }
  {
    const id = 'pay-list-refunded'
    const question = 'After the owner refunds a payment that had no order, does the admin list stop showing it?'
    if (failure || !Array.isArray(rows)) lines.push(line(id, question, false, `It answered no: ${failure || 'the list is not a list'}.`))
    else {
      const ids = (rows as Array<Record<string, unknown>>).map((row) => row.paymentIntentId)
      const gone = !ids.includes('pi_list_refunded')
      const partKept = ids.includes('pi_list_partial')
      if (gone && partKept) lines.push(line(id, question, true, 'It answered yes: the refunded payment is gone, and the one refunded only in part still shows.'))
      else lines.push(line(id, question, false, `It answered no: ${gone ? '' : 'the refunded payment still shows'}${!gone && !partKept ? '; ' : ''}${partKept ? '' : 'the payment refunded only in part is missing'}.`))
    }
  }
  {
    const id = 'leak-list'
    const question = "Does the admin list carry a customer's name, email, address or phone?"
    if (failure || !Array.isArray(rows)) lines.push(line(id, question, false, `It could not be searched: ${failure || 'the list is not a list'}.`))
    else {
      const found = privateMarksIn(JSON.stringify(rows))
      if (found.length) lines.push(line(id, question, false, `It answered yes: the list holds ${found.join(', ')}.`))
      else lines.push(line(id, question, true, 'It answered no: none of the planted details is in the list.'))
    }
  }
  {
    const id = 'write-admin'
    const question = 'Does the admin area ever ask Stripe or Sanity to change anything?'
    const writes = calls.filter((call) => (call.system === 'stripe' && !STRIPE_READS.includes(call.method)) || (call.system === 'sanity' && call.method !== 'fetch' && call.method !== 'unknown question'))
    if (failure) lines.push(line(id, question, false, `It could not be watched: ${failure}.`))
    else if (writes.length) lines.push(line(id, question, false, `It answered yes: it called ${writes.map((call) => `${call.system} ${call.method}`).join(', ')}.`))
    else {
      const reads = calls.filter((call) => call.system === 'stripe' || call.system === 'sanity').length
      lines.push(line(id, question, true, `It answered no: all ${reads > 0 ? 'its calls were' : 'calls were'} reads.`))
    }
  }
  {
    const id = 'pay-list-states'
    const question = 'Does the query show each unresolved payment with its exact order state (mismatch with the expected total), newest first, and hide matching paid and legacy-ordered ones?'
    const direct = await tryImport('@/features/admin/queries/getPaymentsWithoutOrder')
    if (direct.missing) lines.push(line(id, question, false, `It answered no: ${direct.missing}.`))
    else {
      const now = Date.now()
      const base = Math.floor(now / 1000)
      const found = [
        { id: 'pi_paid', amount: 1000, currency: 'pln', created: base - 100, liveMode: true },
        { id: 'pi_match', amount: 1006, currency: 'pln', created: base - 110, liveMode: true },
        { id: 'pi_mismatch', amount: 1005, currency: 'pln', created: base - 120, liveMode: true },
        { id: 'pi_cur', amount: 1000, currency: 'eur', created: base - 175, liveMode: false },
        { id: 'pi_legacy', amount: 1001, currency: 'pln', created: base - 50, liveMode: false },
        { id: 'pi_wait', amount: 1002, currency: 'pln', created: base - 200, liveMode: false },
        { id: 'pi_missing', amount: 1003, currency: 'pln', created: base - 150, liveMode: true },
        { id: 'pi_exp', amount: 1004, currency: 'pln', created: base - 300, liveMode: false },
      ]
      const states: Record<string, { state: string; totalGrosz?: number }> = {
        pi_paid: { state: 'paid', totalGrosz: 1000 },
        pi_match: { state: 'paid', totalGrosz: 1006 },
        pi_mismatch: { state: 'paid', totalGrosz: 1000 },
        pi_cur: { state: 'paid', totalGrosz: 1000 },
        pi_wait: { state: 'awaiting_payment' },
        pi_exp: { state: 'expired' },
      }
      const fakePorts = {
        listSucceededPayments: async () => found,
        findOrderedPaymentIds: async () => ['pi_legacy'],
        ordersForPayments: async (ids: string[]) => new Map(ids.filter((pi) => states[pi]).map((pi) => [pi, states[pi]] as const)),
      }
      try {
        const rows = await direct.mod.getPaymentsWithoutOrder(fakePorts, now) as Array<{ paymentIntentId: string; orderState: string; expectedGrosz?: number; liveMode: boolean }>
        const got = rows.map((r) => `${r.paymentIntentId}:${r.orderState}:${r.liveMode ? 'live' : 'test'}${r.expectedGrosz === undefined ? '' : `:expected=${r.expectedGrosz}`}`).join(', ')
        const want = 'pi_mismatch:mismatch:live:expected=1000, pi_missing:missing:live, pi_cur:mismatch:test:expected=1000, pi_wait:awaiting_payment:test, pi_exp:expired:test'
        if (got === want) lines.push(line(id, question, true, `It answered yes: it showed [${got}].`))
        else lines.push(line(id, question, false, `It answered no: it showed [${got}], not [${want}].`))
      } catch (error) {
        lines.push(line(id, question, false, `It answered no: it broke: ${firstLine(error)}.`))
      }
    }
  }
  lines.push(await lostMessage())
  lines.push(await silentStripe())
  lines.push(await sentOnce())
  lines.push(await namesCourier())
  lines.push(await wrongNumber())
  lines.push(await buyersWords())
  lines.push(await emailFails())
  lines.push(await findsOrder())
  lines.push(await shelfCount())
  return lines
}

// ---- The orders and the stock ---------------------------------------------------

// A paid order as the checkout hands it out.
function paidOrder(id: string, change = {}) {
  return {
    id, paymentId: `pi_${id}`, paidAt: 1, totalGrosz: 6_499, refundedGrosz: 0, disputedGrosz: 0,
    email: PRIVATE.email, name: PRIVATE.name, phone: PRIVATE.phone,
    shipTo: { regionCode: 'PL', postalCode: PRIVATE.postalCode, street: PRIVATE.street, streetNumber: PRIVATE.streetNumber, city: PRIVATE.city },
    shipMethod: 'dpd_dpdclassic', lines: [{ offerId: 'cedar-oar', qty: 2, title: 'Cedar Oar', unitGrosz: 1_999 }], sent: null, ...change,
  }
}

function ownerAtWork(store = {}) {
  resetWorld()
  setOwnerList(OWNER)
  signInAs({ email: OWNER, emailVerified: true, twoFactorEnabled: true, signedInAt: Date.now() - 5 * MINUTE, providers: ['credential'] })
  setStore(store)
}

// Asks one question of a fresh shop with the owner signed in. look returns what is wrong; a crash is wrong too.
async function asked(id: string, question: string, right: string, store: object, look: () => Promise<string[]>) {
  ownerAtWork(store)
  try {
    const wrong = await look()
    return line(id, question, wrong.length === 0, wrong.length ? `It went wrong: ${wrong.join('; ')}.` : right)
  } catch (error) {
    return line(id, question, false, `It broke instead: ${firstLine(error)}.`)
  }
}

function differs(what: string, got: unknown, want: unknown): string[] {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)]
  return a === b ? [] : [`${what} ${a} instead of ${b}`]
}

const emails = () => calls.filter((call) => call.system === 'email').map((call) => call.mail)
const callsOf = (method: string) => calls.filter((call) => call.method === method).map((call) => call.args)

let confirming = 0
let atOnce = 0

const lostMessage = () => asked(
  'pay-lost-message',
  "When Stripe's message about a payment got lost, does opening the page confirm its order, and still show the payment if that fails?",
  'It answered yes: the waiting order was confirmed and left the list; the one that could not be confirmed shows as an order that waits, and the one whose order had expired as money with no order.',
  {
    states: { pi_lost: 'awaiting_payment', pi_stuck: 'awaiting_payment', pi_done: 'paid', pi_late: 'expired' },
    confirm: async (id: string) => {
      atOnce = Math.max(atOnce, ++confirming)
      await new Promise((next) => setTimeout(next))
      confirming--
      if (id === 'pi_stuck') throw new Error('stand-in checkout refuses')
    },
  },
  async () => {
    setStripePayments(['pi_lost', 'pi_stuck', 'pi_done', 'pi_late'].map((id, i) => payment(id, 'succeeded', 10 + i, 5_000)))
    const { getPaymentsWithoutOrder } = await import('@/features/admin/server')
    const shown = (await getPaymentsWithoutOrder()).map((row) => [row.paymentIntentId, row.orderState])
    return [
      ...differs('it confirmed', callsOf('confirmPayment').flat().sort(), ['pi_lost', 'pi_stuck']),
      ...differs('at once it confirmed', atOnce, 1),
      ...differs('it showed', shown, [['pi_stuck', 'awaiting_payment'], ['pi_late', 'expired']]),
    ]
  },
)

const silentStripe = () => asked(
  'pay-silent',
  'When Stripe does not answer, do the orders still show, with the payments said to be unchecked?',
  'It answered yes: the payments came back as not checked, and the order still showed.',
  { orders: [paidOrder('order-one')] },
  async () => {
    setStripeDown(true)
    const { getPaymentsWithoutOrder, getOrders } = await import('@/features/admin/server')
    return [
      ...differs('payments', await getPaymentsWithoutOrder(), null),
      ...differs('orders', (await getOrders()).map((order) => order.id), ['order-one']),
    ]
  },
)

const sentOnce = () => asked(
  'send-once',
  'Can marking an order sent twice email its buyer twice?',
  'It answered no: one email went out, to the buyer, with the number and its tracking page, and the second try was refused.',
  { orders: [paidOrder('order-one')] },
  async () => {
    const { markSentAction } = await import('@/features/admin/actions/markSentAction')
    const first = await markSentAction('order-one', ' proof-0001 pl ')
    const second = await markSentAction('order-one', 'PROOF0002PL')
    const { getOrders } = await import('@/features/admin/server')
    const sent = emails()
    return [
      ...differs('it kept', (await getOrders())[0].sent, { tracking: 'PROOF0001PL', at: 1, emailed: true }),
      ...differs('answers', [first.ok, second.ok], [true, false]),
      ...differs('emails to', sent.map((mail) => mail.to), [PRIVATE.email]),
      ...(sent[0]?.html.includes('https://tracktrace.dpd.com.pl/parcelDetails?p1=PROOF0001PL') ? [] : ['the email lacks the tracking page']),
    ]
  },
)

// Every service to the door that AlleKurier offered on 2026-12-25, as the checkout stores it, and InPost's as its list of codes spells it.
const SERVICES = {
  dpd_dpdclassic: 'DPD', inpostk_inpostcourier: 'InPost', inpostcourier_inpostcourier: 'InPost', dhl_dhlstandard: 'DHL',
  ups_upsstandard: 'UPS', ups_upsexpresssaver: 'UPS', ups_upsaccesspointtodoor: 'UPS', fedex_fedex: 'FedEx',
}

const namesCourier = () => asked(
  'send-courier',
  'For every courier service the shop sells, does the email name the courier and link its page for the parcel?',
  'It answered yes: each of the 8 came with its courier and a link that ends in the number.',
  {},
  async () => {
    const { markSentAction } = await import('@/features/admin/actions/markSentAction')
    const without = []
    for (const [shipMethod, name] of Object.entries(SERVICES)) {
      ownerAtWork({ orders: [paidOrder('order-one', { shipMethod })] })
      await markSentAction('order-one', 'PROOF0001')
      const html = String(emails()[0]?.html)
      if (!html.includes(`on its way with ${name}.`) || !/href="https:[^"]+=PROOF0001"/.test(html)) without.push(shipMethod)
    }
    return differs('without its courier', without, [])
  },
)

const wrongNumber = () => asked(
  'send-number',
  "Can an order be marked sent without a real parcel number?",
  'It answered no: nothing, spaces, a link, a word and a number too short were each refused, and nothing was marked.',
  { orders: [paidOrder('order-one')] },
  async () => {
    const { markSentAction } = await import('@/features/admin/actions/markSentAction')
    const accepted = []
    for (const text of ['', '   ', 'https://tracktrace.dpd.com.pl/parcelDetails?p1=1', 'DPDCOURIER', '1234567']) {
      if ((await markSentAction('order-one', text)).ok) accepted.push(text)
    }
    return [...differs('it accepted', accepted, []), ...differs('it marked', callsOf('markSent'), [])]
  },
)

const buyersWords = () => asked(
  'send-words',
  "Can a buyer's name or address put code into the shop's email?",
  'It answered no: the planted tags arrived as plain text.',
  { orders: [paidOrder('order-one', { name: '<img src=x onerror=alert(1)>', shipTo: { regionCode: 'PL', postalCode: '99-417', street: '"><script>', streetNumber: '1', city: 'Quillmarsh' } })] },
  async () => {
    const { markSentAction } = await import('@/features/admin/actions/markSentAction')
    await markSentAction('order-one', 'PROOF0001')
    const html = String(emails()[0]?.html)
    return [
      ...(/<img|<script/i.test(html) ? ['a planted tag is live'] : []),
      ...(html.includes('&#60;img src=x') && html.includes('&#60;script') ? [] : ['the planted words are missing']),
    ]
  },
)

const emailFails = () => asked(
  'send-no-email',
  'Is the owner told when the order is marked but the email to its buyer failed?',
  'It answered yes: both when the email service refused and when it did not answer; the order stayed marked, its buyer kept as not emailed.',
  {},
  async () => {
    const { markSentAction } = await import('@/features/admin/actions/markSentAction')
    const { getOrders } = await import('@/features/admin/server')
    const wrong = []
    for (const emailTaken of [false, 'broken']) {
      ownerAtWork({ orders: [paidOrder('order-one')], emailTaken })
      const answer = await markSentAction('order-one', 'PROOF0001')
      if (answer.ok || !/email/.test(answer.text)) wrong.push(`email ${emailTaken}: it said "${answer.text}"`)
      wrong.push(...differs('parcel', (await getOrders())[0].sent, { tracking: 'PROOF0001', at: 1, emailed: false }))
    }
    return wrong
  },
)

const findsOrder = () => asked(
  'find-order',
  'Does the owner find an order by its number, and by part of a name or email whatever the capitals and accents?',
  'It answered yes: each search found its one order, and blank or unknown words found none.',
  { orders: [paidOrder('1a2b3c4d-0000', { name: 'Łucja Zażółć', email: 'lucja@harbour.invalid' }), paidOrder('9f8e7d6c-0000')] },
  async () => {
    const { findOrdersAction } = await import('@/features/admin/actions/findOrdersAction')
    const wrong = []
    for (const [words, want] of [
      ['1a2b3c4d', ['1a2b3c4d-0000']],
      ['lucja zazolc', ['1a2b3c4d-0000']],
      ['LUCJA@harbour', ['1a2b3c4d-0000']],
      ['halloway', ['9f8e7d6c-0000']],
      ['   ', []],
      ['nobody', []],
    ] as [string, string[]][]) {
      wrong.push(...differs(`"${words}" found`, (await findOrdersAction(words)).map((order) => order.id), want))
    }
    return wrong
  },
)

const shelfCount = () => asked(
  'stock-count',
  'Can the owner save a count that is no whole number of units?',
  'It answered no: nothing, a minus, a fraction, a word and a huge number were each refused, and a real count was saved as typed.',
  {},
  async () => {
    const { setShelfAction } = await import('@/features/admin/actions/setShelfAction')
    const accepted = []
    for (const count of ['', '-1', '1.5', '1e3', 'ten', '123456']) {
      if ((await setShelfAction('cedar-oar', 5, count)).ok) accepted.push(count)
    }
    const real = await setShelfAction('cedar-oar', 5, ' 7 ')
    return [...differs('it accepted', accepted, []), ...differs('a real count', real.ok, true), ...differs('it saved', callsOf('setShelf'), [['cedar-oar', 5, 7]])]
  },
)
