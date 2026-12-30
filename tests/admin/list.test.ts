// The admin list: paid payments that have no order.
//
// Stripe holds 150 paid payments made up for this proof, plus a failed, a
// cancelled and a still-processing one. Sanity holds an order for every paid one
// except the 121st newest, which sits on Stripe's second page. Every payment
// carries a made-up customer's private details. One more paid payment with no
// order was refunded in full, and one in part; Stripe keeps both as succeeded.

import {
  calls, line, tryImport, firstLine, signInAs, setOwnerList, setStripePayments, setSanityOrders,
  privateMarksIn, resetWorld, OWNER, PRIVATE, STRIPE_READS,
} from './standins.mjs'

export const title = 'The list of paid payments with no order'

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
  return lines
}
