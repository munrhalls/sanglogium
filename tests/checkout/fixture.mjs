// Checkout proofs fixture: real format, alien content (docs/features/checkout/proofs.md "Fixture").
// Imports nothing from the runtime; each proof file passes its createStore to world / sharedWorld.

import { randomUUID } from 'node:crypto'
import { startDatabase, startSharedDatabase } from './database.mjs'
import { clock, botCheck, catalog, bank } from './stand-ins.mjs'

export const START = 1767225600000
export const MIN = 60 * 1000
export const SHIP = { method: 'proof-courier', grosz: 2500 }
export const CRON = 'proof-cron'

export const buyerOne = {
  email: 'one@proof.invalid',
  name: 'Proof One',
  phone: '+48 500 000 001',
  ipHash: 'ip-one',
  shipTo: { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '1', city: 'Proofów' },
}

export const buyerTwo = {
  email: 'two@proof.invalid',
  name: 'Proof Two',
  phone: '+48 500 000 002',
  ipHash: 'ip-two',
  shipTo: { regionCode: 'PL', postalCode: '00-001', street: 'Proofowa', streetNumber: '2', city: 'Proofów' },
}

export const foreignPayment = {
  id: 'pi_foreign',
  status: 'succeeded',
  amount: 5000,
  currency: 'pln',
  clientSecret: 'pi_foreign_secret',
  metadata: {},
  shipping: null,
  receiptEmail: null,
  charge: { id: 'ch_foreign', amount: 5000 },
  created: START / 1000,
}

const STOCK = [
  ['proof-amp', 1],
  ['proof-cable', 2],
  ['proof-fuse', 5],
]

const PRICES = {
  'proof-amp': { title: 'Proof Amp', unitGrosz: 100000 },
  'proof-cable': { title: 'Proof Cable', unitGrosz: 25000 },
  'proof-fuse': { title: 'Proof Fuse', unitGrosz: 3999 },
  'proof-ghost': { title: 'Proof Ghost', unitGrosz: null },
  'proof-new': { title: 'Proof New', unitGrosz: 5000 },
}

export async function world(createStore) {
  const { db, sql, statements } = await startDatabase()
  const store = createStore(db)
  for (const [offerId, n] of STOCK) await store.addUnits(offerId, n)
  const theClock = clock(START)
  const theBank = bank(theClock)
  const theCatalog = catalog(PRICES)
  const theBotCheck = botCheck()
  const ports = { store, bank: theBank, catalog: theCatalog, clock: theClock, botCheck: theBotCheck, cronSecret: CRON }
  return {
    db,
    sql,
    statements,
    store,
    bank: theBank,
    catalog: theCatalog,
    clock: theClock,
    botCheck: theBotCheck,
    ports,
    cronSecret: CRON,
  }
}

export async function sharedWorld(createStore, n) {
  const { dbs, sql } = await startSharedDatabase(n)
  const stores = dbs.map((d) => createStore(d))
  for (const [offerId, units] of STOCK) await stores[0].addUnits(offerId, units)
  return { stores, sql }
}

export function payInput(buyer, lines, expectedTotal, extra = {}) {
  return {
    idemKey: randomUUID(),
    botToken: 'pass',
    ipHash: buyer.ipHash,
    lines: Object.entries(lines).map(([offerId, qty]) => ({ offerId, qty })),
    email: buyer.email,
    name: buyer.name,
    phone: buyer.phone,
    shipTo: buyer.shipTo,
    ship: SHIP,
    expectedTotal,
    sessionOrderId: null,
    ...extra,
  }
}
