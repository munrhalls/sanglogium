// The session and the shipping rates the save actions call.
// The real session talks to the cookie and the real rates to the carrier. None is used here.
// The proof scripts the rates and reads what was saved.

let rates = { kind: 'ok', shippingOptions: [] }
let rateAsks = []
let current = null
let saves = 0
let snapshot = null

export function beginSession(row) {
  saves = 0
  snapshot = null
  rates = { kind: 'ok', shippingOptions: [] }
  rateAsks = []
  const data = {
    basket: [{ productId: 'a', quantity: 1 }],
    address: undefined,
    shippingCode: 'old',
    shippingCost: 500,
    shippingMethodName: 'Old',
    shippingCarrier: 'OldCarrier',
    shippingEstimatedDays: 2,
    ...row,
  }
  data.save = async () => {
    saves += 1
    const { save, ...rest } = data
    snapshot = structuredClone(rest)
  }
  current = data
  return current
}

export function getCheckoutSession() {
  if (!current) {
    const error = new Error('no session was started')
    error.proofBroken = true
    throw error
  }
  return current
}

export function saveCount() {
  return saves
}

export function savedSnapshot() {
  return snapshot
}

export function scriptRates(result) {
  rates = result
}

export function rateRequests() {
  return rateAsks
}

export async function getShippingRates(input) {
  rateAsks.push(structuredClone(input))
  return rates
}

// Only the old shop calls this; the task that removes the registry check removes it too.
export async function checkAddress(address) {
  return { status: 'ACCEPT', address }
}
