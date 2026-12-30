// If Anna, Ben and a stranger each do random things in the shop, hundreds in a
// row, does any of them ever see or change what is not theirs?
//
// Cannot lie: Everything made carries its own mark. A simple record kept beside
// the shop says whose each mark is, and after every act what a person can see
// must be exactly their marks: none missing, none of anyone else's.
//
// The acts come from fixed seeds, so every run is the same and a NO names the
// seed and step that show it again.

import { prove, customer, Browser, order, openPage, exportFor, act, addressForm, linkFor, openVerifyLink } from './shop.test.ts'
import { atCheckout } from './stand-ins/checkout.mjs'
import { all, put } from './stand-ins/sanity.mjs'
import { clock, hours } from './stand-ins/world.mjs'

const SEEDS = [1, 2, 3, 4]
const STEPS = 60

// Mulberry32: a small well-known generator; the same seed always gives the same numbers in [0, 1).
function numbersFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const marksIn = (value) => [...new Set(JSON.stringify(value ?? '').match(/mark-\d+-/g) ?? [])].sort().join(' ')

async function play(seed) {
  const next = numbersFrom(seed)
  const pick = (list) => list[Math.floor(next() * list.length)]
  let made = 0
  const mark = () => `mark-${seed}${String((made += 1)).padStart(4, '0')}-`

  const anna = await customer(`anna${seed}`)
  const ben = await customer(`ben${seed}`)
  const stranger = new Browser('stranger')
  const people = [anna, ben]

  // The record: who should see what. `email` is what each account is under now.
  const addresses = new Map(people.map((who) => [who, new Map()]))   // person -> key -> mark
  const oldOrders = new Map(people.map((who) => [who, new Map()]))   // person -> order number -> mark
  const paid = []                                                     // { email, number, mark }
  const keys = ['00000000-0000-4000-8000-000000000000']               // every address key there ever was
  const numbers = ['SL-1']                                            // every order number there ever was
  const spare = [`spare${seed}@example.com`, `other${seed}@example.com`]
  const paidBy = (who) => paid.filter((one) => one.email === who.email)
  const ordersOf = (who) => [...oldOrders.get(who).entries(), ...paidBy(who).map((one) => [one.number, one.mark])]
  const anyone = () => pick([anna, ben, stranger])
  const name = (who) => (who === stranger ? 'a stranger' : who === anna ? 'Anna' : 'Ben')

  const acts = {
    async 'saves an address'() {
      const who = anyone()
      const street = mark()
      await act(who, 'account/actions/addAddressAction', addressForm(street))
      if (who !== stranger) {
        const { _key } = all('userProfile').find((doc) => doc.authId === who.userId).addresses.find((one) => one.street === street) ?? {}
        addresses.get(who).set(_key, street)
        keys.push(_key)
      }
      return name(who)
    },
    async 'changes an address'() {
      const [who, key, street] = [anyone(), pick(keys), mark()]
      await act(who, 'account/actions/updateAddressAction', key, addressForm(street))
      if (addresses.get(who)?.has(key)) addresses.get(who).set(key, street)
      return name(who)
    },
    async 'removes an address'() {
      const [who, key] = [anyone(), pick(keys)]
      await act(who, 'account/actions/removeAddressAction', key)
      addresses.get(who)?.delete(key)
      return name(who)
    },
    async 'pays an order'() {
      const [email, title] = [pick([anna.email, ben.email, ...spare]), mark()]
      const { number } = await atCheckout(pick([email, email.toUpperCase()]), { title })
      paid.push({ email, number, mark: title })
      numbers.push(number)
      return `someone at ${email}`
    },
    async 'has an order from before the new checkout'() {
      const [who, product] = [pick(people), mark()]
      const doc = order(who)
      put({ ...doc, items: [{ _key: 'item', productName: product }] })
      oldOrders.get(who).set(doc.orderNumber, product)
      numbers.push(doc.orderNumber)
      return name(who)
    },
    async 'opens an order by its number'() {
      const [who, number] = [anyone(), pick(numbers)]
      const { element } = await openPage(who, 'orders/[orderNumber]', { orderNumber: number })
      const hers = who !== stranger && ordersOf(who).some(([own]) => own === number)
      if (Boolean(element) !== hers) throw new Error(`${name(who)} ${hers ? 'could not open her or his own order' : 'opened an order that is not theirs'}`)
      return name(who)
    },
    async 'moves to another email'() {
      const [who, email] = [pick(people), pick([anna.email, ben.email, ...spare])]
      if (email === who.email) return name(who)
      clock.forward(hours(1))
      await who.signIn()
      await who.send('/change-email', { body: { newEmail: email, callbackURL: '/account' } })
      const link = linkFor(email, 'Verify')
      const free = !people.some((one) => one.email === email)
      if (free) {
        await openVerifyLink(who, link)
        for (const one of paidBy(who)) one.email = email
        spare.splice(spare.indexOf(email), 1, who.email)
        who.email = email
      }
      return name(who)
    },
  }

  for (let step = 1; step <= STEPS; step += 1) {
    const what = pick(Object.keys(acts))
    const at = (who) => `seed ${seed}, step ${step} (${who} ${what})`
    let who
    try {
      who = await acts[what]()
    } catch (error) {
      if (error.proofBroken) throw error
      return `${at('someone')}: ${error.message}`
    }
    if ((await exportFor(stranger)).status !== 401) return `${at(who)}: the stranger got an export`
    for (const person of people) {
      const street = [...addresses.get(person).values()].sort().join(' ')
      const orders = ordersOf(person)
      const everything = [...addresses.get(person).values(), ...orders.map(([, own]) => own)].sort().join(' ')
      const owned = new Map(orders)
      const list = (await openPage(person, 'orders')).element?.props.orders.map((one) => owned.get(one.orderNumber) ?? 'a foreign order').sort().join(' ')
      const checks = [
        ['address page', marksIn((await openPage(person, 'addresses')).element?.props), street],
        ['order list', list, orders.map(([, own]) => own).sort().join(' ')],
        ['export', marksIn((await exportFor(person)).text), everything],
      ]
      for (const [where, shown, expected] of checks) if (shown !== expected) return `${at(who)}: ${name(person)}'s ${where} showed ${shown || 'nothing'} and should show ${expected || 'nothing'}`
    }
  }
  return null
}

prove('If Anna, Ben and a stranger each do random things in the shop, hundreds in a row, does any of them ever see or change what is not theirs?', 'no', async () => {
  for (const seed of SEEDS) {
    const problem = await play(seed)
    if (problem) return problem
  }
  return null
})
