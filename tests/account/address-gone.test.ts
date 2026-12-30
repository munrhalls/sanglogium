// If Anna removes an address in one tab and saves it in another, does it come
// back?
//
// Cannot lie: Saving an address that is still there works in the same run.

import { prove, customer, act, addressForm } from './shop.test.ts'
import { all } from './stand-ins/sanity.mjs'

prove('If Anna removes an address in one tab and saves it in another, does it come back?', 'no', async () => {
  const anna = await customer('anna')
  await act(anna, 'account/actions/addAddressAction', addressForm('Old Street'))
  const saved = () => all('userProfile')[0].addresses.map(({ _key, street }) => ({ key: _key, street }))
  const [{ key }] = saved()
  await act(anna, 'account/actions/updateAddressAction', key, addressForm('New Street'))
  if (saved()[0].street !== 'New Street') throw new Error('control: an address that is there could not be changed')
  await act(anna, 'account/actions/removeAddressAction', key)
  const late = await act(anna, 'account/actions/updateAddressAction', key, addressForm('Back Street'))
  if (saved().length) return `the address she removed is back as ${saved()[0].street}`
  return late.result?.error ? null : 'it stays away, but the page tells her it was saved'
})
