// Can someone without an account or a key read Anna's profile in Sanity?
//
// Cannot lie: Her profile holds her email and address, and the same stranger can
// read a product.

import { prove, customer, act, addressForm } from './shop.test.ts'
import { all, put, strangerReads } from './stand-ins/sanity.mjs'

prove('Can someone without an account or a key read Anna\'s profile in Sanity?', 'no', async () => {
  const anna = await customer('anna')
  await act(anna, 'account/actions/addAddressAction', addressForm('Anna Street'))
  const kept = JSON.stringify(all('userProfile'))
  if (!kept.includes(anna.email) || !kept.includes('Anna Street')) throw new Error('control: her profile does not hold her email and address')
  put({ _id: 'product-1', _type: 'product' })
  if ((await strangerReads('*[_type == "product"]')).length !== 1) throw new Error('control: a stranger could not read a product')
  const read = JSON.stringify(await strangerReads('*'))
  const hers = [['her email', anna.email], ['her address', 'Anna Street']].filter(([, value]) => read.includes(value)).map(([what]) => what)
  return hers.length ? `anyone can read ${hers.join(' and ')}` : null
})
