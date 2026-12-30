// Does Anna's export hold what the shop's staff wrote down about her orders?
//
// Cannot lie: The same order carries a note of her own, which the export must
// hold.

import { prove, customer, order, exportFor } from './shop.test.ts'
import { put } from './stand-ins/sanity.mjs'

prove('Does Anna\'s export hold what the shop\'s staff wrote down about her orders?', 'no', async () => {
  const anna = await customer('anna')
  put({ ...order(anna), metadata: { source: 'web', customerNotes: 'Please ring twice', notes: 'Difficult buyer', tags: ['watch-this-one'] } })
  const { text } = await exportFor(anna)
  if (!text.includes('Please ring twice')) throw new Error('control: her own note is not in the export')
  return /Difficult buyer|watch-this-one/.test(text) ? 'it holds the staff\'s note and tag' : null
})
