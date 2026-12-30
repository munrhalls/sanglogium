import { checkoutKey } from '@/features/checkout/core/rules/checkoutKey'
import { finishCheckoutAction } from '@/features/checkout/actions/finishCheckoutAction'
// The basket the rate was for.
//
// A delayed receipt clears only the purchased basket in both memory and storage.
// A shipping price stays only for the goods it was offered for.
// The parcel is the sum of quantities of each product. The same goods, in any
// line order, or split across lines, are the same parcel. A different quantity
// or a different product is a different parcel, and the old price is then gone.
// The address stays. Checkout still opens on the address step.
//
// A PASS line ended as its sentence says. A NO line did not, and the text after
// NO is what actually happened. A NO is a true answer. Do not edit the sentence
// to match the shop.
//
// The goods and the price are written here. Nothing here waits, rolls dice, or
// calls the carrier, the registry, the bank, or Sanity. The same run twice
// gives the same answer.
//
// 0 every line passed. 1 one or more lines are NO. 2 the proof itself broke.
//
// node --experimental-strip-types --import ./tools/alias-loader.mjs --import ./tests/checkout/load.mjs --import ./tests/checkout/save-load.mjs tests/checkout/basket.test.ts

import { initCheckoutSessionAction } from '@/features/checkout/actions/initCheckoutSessionAction'
import { finishOpenCheckout, idemKeyFor } from '@/features/checkout/state/idemKey'
import { beginSession } from './save-stand.mjs'

const ONE = [{ productId: 'a', quantity: 1 }]
const TWO = [{ productId: 'a', quantity: 2 }]
const SPLIT = [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 1 }]
const BOTH = [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }]
const SWAPPED = [{ productId: 'b', quantity: 1 }, { productId: 'a', quantity: 1 }]
const OTHER = [{ productId: 'b', quantity: 1 }]

const SHIPPING = {
  address: { city: 'Krakow' },
  shippingCode: 'inpost',
  shippingCost: 1550,
  shippingMethodName: 'Locker',
  shippingCarrier: 'InPost',
  shippingEstimatedDays: 2,
  shippingFor: 'a:1',
}

function proofBroken(message) {
  const error = new Error(`proof broken: ${message}`)
  error.proofBroken = true
  throw error
}

function totals(items) {
  const map = new Map()
  for (const item of items) map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity)
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).join('|')
}

function sameGoods(left, right) {
  return totals(left) === totals(right)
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
    await run()
    return { kind: 'done' }
  } catch (error) {
    if (error?.proofBroken) throw error
    if (isRedirect(error)) return { kind: 'go', url: redirectUrl(error) }
    return { kind: 'stop', error }
  }
}

function ruler() {
  if (!sameGoods(ONE, ONE) || !sameGoods(TWO, SPLIT) || !sameGoods(BOTH, SWAPPED)) return 'the same goods were called different'
  if (sameGoods(ONE, TWO) || sameGoods(ONE, OTHER) || sameGoods(BOTH, ONE) || sameGoods(ONE, [])) return 'different goods were called the same'
  if (SHIPPING.shippingCost !== 1550) return 'the written price is not 1550 grosze'
  return null
}

function shippingKept(row) {
  return row.shippingCode === 'inpost'
    && row.shippingCost === 1550
    && row.shippingMethodName === 'Locker'
    && row.shippingCarrier === 'InPost'
    && row.shippingEstimatedDays === 2
    && row.shippingFor === 'a:1'
}

function shippingCleared(row) {
  return row.shippingCode === undefined
    && row.shippingCost === undefined
    && row.shippingMethodName === undefined
    && row.shippingCarrier === undefined
    && row.shippingEstimatedDays === undefined
    && row.shippingFor === undefined
}

function basketIs(row, items) {
  return JSON.stringify(row.basket) === JSON.stringify(items)
}

async function start(from, items) {
  const row = beginSession({ ...SHIPPING, basket: from })
  const result = await ask(() => initCheckoutSessionAction(items))
  return { row, result }
}

function opened(result) {
  if (result.kind === 'go' && result.url === '/checkout/address') return null
  if (result.kind === 'go') return `sent to ${result.url}`
  if (result.kind === 'stop') return `stopped: ${result.error?.message ?? result.error}`
  return 'continued'
}

async function stay(from, items) {
  const { row, result } = await start(from, items)
  const step = opened(result)
  if (step) return step
  if (row.address?.city !== 'Krakow') return 'the address was dropped'
  if (!basketIs(row, items)) return 'the basket was not replaced'
  if (!shippingKept(row)) return 'the shipping price for these goods was dropped'
  return null
}

async function drop(from, items) {
  const { row, result } = await start(from, items)
  const step = opened(result)
  if (step) return step
  if (row.address?.city !== 'Krakow') return 'the address was dropped'
  if (!basketIs(row, items)) return 'the basket was not replaced'
  if (!shippingCleared(row)) return 'the old shipping price was kept'
  return null
}

let stored
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => stored ?? null,
    setItem: (_, value) => { stored = value },
  },
})
const { default: basket } = await import('@/features/basket/state/basketStore')

function receipt(paid, current, saved, shouldClear) {
  return () => {
    basket.setState({ items: current })
    stored = JSON.stringify({ state: { items: saved }, version: 0 })
    basket.getState().clearIfPurchased(paid)
    const actual = [basket.getState().items, JSON.parse(stored).state.items]
    const expected = shouldClear ? [[], []] : [current, saved]
    return JSON.stringify(actual) === JSON.stringify(expected) ? null : `got ${JSON.stringify(actual)}`
  }
}

async function retryKeys(receiptId, replace = false) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const storage = {
    getItem(name) { return this[name] ?? null },
    setItem(name, value) { this[name] = value },
    removeItem(name) { delete this[name] },
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
  try {
    const before = idemKeyFor('basket')
    const unrelated = idemKeyFor('other-basket')
    const row = beginSession({ orderId: 'current', completedOrderId: 'previous', orderTotal: 6499, orderIdemKey: before })
    row.orderRequestKey = await checkoutKey(row, row.orderTotal)
    storage.setItem('checkout-idem:' + row.orderRequestKey, before)
    const request = row.orderRequestKey
    const finishing = finishOpenCheckout(receiptId)
    if (replace) storage.setItem('checkout-idem:' + request, 'replacement')
    const later = idemKeyFor('later')
    const done = await finishing
    if (done !== (receiptId === 'current')) return 'finished the wrong order'
    if (idemKeyFor('later') !== later) return 'lost the key created during confirmation'
    if (idemKeyFor('other-basket') !== unrelated) return 'lost another open purchase'
    if (replace && idemKeyFor(request) !== 'replacement') return 'removed a replacement key'
    if ((idemKeyFor(request) === before) === done) return 'unexpected retry key after receipt'
    return null
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
}

async function finishSession(change, expected) {
  const row = beginSession({ ...SHIPPING, basket: ONE, orderId: 'paid', orderTotal: 6499 })
  row.orderRequestKey = await checkoutKey(row, row.orderTotal)
  Object.assign(row, change)
  await finishCheckoutAction('paid')
  if (row.orderId || row.completedOrderId !== 'paid') return 'order was not retired'
  return basketIs(row, expected) ? null : 'wrong session basket after receipt'
}

const groups = [
  {
    question: 'Only the open receipt resets payment retries.',
    cases: [
      ['Replaying a lost receipt response never clears a later basket', async () => {
        const row = beginSession({ basket: ONE, orderId: 'paid', orderIdemKey: 'key', orderTotal: 6499 })
        row.orderRequestKey = await checkoutKey(row, 6499)
        const first = await finishCheckoutAction('paid')
        row.basket = BOTH
        const again = await finishCheckoutAction('paid')
        return first.clearBasket && again.idemKey === 'key' && !again.clearBasket && basketIs(row, BOTH)
          ? null : 'unsafe receipt replay'
      }],
      ['Blocked or discarded storage cannot issue an unrecoverable payment key', () => {
        const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
        try {
          Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('blocked') } })
          if (idemKeyFor('blocked') !== null) return 'issued a key with storage blocked'
          const discarded = { getItem: () => null, setItem: () => {} }
          Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: discarded })
          return idemKeyFor('discarded') === null ? null : 'issued a key that was not saved'
        } finally {
          if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
          else Reflect.deleteProperty(globalThis, 'sessionStorage')
        }
      }],
      ['A different purchase keeps its key even for the same basket', () => retryKeys('current', true)],
      ['Reopening an old receipt preserves the current retry key', () => retryKeys('previous')],
      ['Finishing the current order allows a repeat purchase and keeps newer keys', () => retryKeys('current')],
      ['Finishing moves the saved bank payment ID to the completed order and clears the open one', async () => {
        const row = beginSession({ basket: ONE, orderId: 'paid', orderPaymentId: 'pi_paid', orderTotal: 6499 })
        row.orderRequestKey = await checkoutKey(row, 6499)
        await finishCheckoutAction('paid')
        return row.completedPaymentId === 'pi_paid' && row.orderPaymentId === undefined ? null : 'payment ID not moved'
      }],
      ['Finishing without a saved bank ID drops an older completed payment ID', async () => {
        const row = beginSession({ basket: ONE, orderId: 'paid', completedOrderId: 'old', completedPaymentId: 'pi_old', orderTotal: 6499 })
        row.orderRequestKey = await checkoutKey(row, 6499)
        await finishCheckoutAction('paid')
        return row.completedPaymentId === undefined ? null : 'stale payment ID kept'
      }],
      ['Finishing moves the approved total to the completed order and clears the open one', async () => {
        const row = beginSession({ basket: ONE, orderId: 'paid', orderTotal: 6499 })
        row.orderRequestKey = await checkoutKey(row, 6499)
        await finishCheckoutAction('paid')
        return row.completedOrderTotal === 6499 && row.orderTotal === undefined ? null : 'approved total not moved'
      }],
      ['Finishing without a saved total replaces an older completed total', async () => {
        const row = beginSession({ basket: ONE, orderId: 'paid', completedOrderId: 'old', completedOrderTotal: 100 })
        row.orderRequestKey = await checkoutKey(row, 6499)
        await finishCheckoutAction('paid')
        return row.completedOrderTotal === undefined ? null : 'stale total kept'
      }],
    ],
  },
  {
    question: 'A paid receipt clears only the basket it bought.',
    cases: [
      ['The matching session basket clears', () => finishSession({}, [])],
      ['A different session basket survives a delayed receipt', () => finishSession({ basket: BOTH }, BOTH)],
      ['Changing the delivery address preserves the session basket', () => finishSession({ address: { city: 'Warsaw' } }, ONE)],
      ['The purchased items clear even in a different order', receipt(BOTH, SWAPPED, SWAPPED, true)],
      ['Split quantities clear together', receipt(SPLIT, TWO, TWO, true)],
      ['An added item stays', receipt(ONE, BOTH, BOTH, false)],
      ['An increased quantity stays', receipt(ONE, TWO, TWO, false)],
      ['A different product stays', receipt(ONE, OTHER, OTHER, false)],
      ['Another tab added an item while payment finished', receipt(ONE, ONE, BOTH, false)],
      ['An edit in memory also prevents clearing', receipt(ONE, TWO, ONE, false)],
    ],
  },
  {
    question: 'A shipping price stays only for the goods it was offered for.',
    cases: [
      ['Six units across two lines are refused before saving', async () => {
        const { row, result } = await start(ONE, BOTH.map(item => ({ ...item, quantity: 3 })))
        return result.kind === 'go' && result.url === '/basket?error=excessive_quantity' && basketIs(row, ONE)
          ? null : 'oversize checkout changed the session'
      }],
      ['Five units are allowed', () => drop(ONE, [{ productId: 'a', quantity: 5 }])],
      ['The same goods keep the price', () => stay(ONE, ONE)],
      ['The same goods in another order keep the price', () => stay(BOTH, SWAPPED)],
      ['The same goods split across lines keep the price', () => stay(TWO, SPLIT)],
      ['A different quantity drops the price', () => drop(ONE, TWO)],
      ['A different product drops the price', () => drop(ONE, OTHER)],
      ['An added product drops the price', () => drop(ONE, BOTH)],
      ['A removed product drops the price', () => drop(BOTH, ONE)],
      ['No goods drop the price', () => drop(ONE, [])],
    ],
  },
]

function brokenFinding(error) {
  if (error?.proofBroken) return error.message
  return `proof broken: ${error?.message ?? error}`
}

async function main() {
  const broken = ruler()
  if (broken) {
    console.log(`proof broken: ${broken}`)
    return 2
  }
  console.log('The same goods are one parcel, and a different parcel is not called the same.')
  if (groups.some((group) => group.cases.length === 0)) {
    console.log('proof broken: a question has no cases')
    return 2
  }
  const results = []
  let broke = false
  for (const group of groups) {
    for (const [name, run] of group.cases) {
      try {
        const finding = await run()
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

main().finally(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
}).then(
  (code) => process.exit(code),
  (error) => {
    console.error(error)
    process.exit(2)
  },
)
