// Analytics proofs: a fresh shop database for each test. A real libSQL database in memory with the checkout's
// tables and, unless told otherwise, the visits tables. Nothing stands in for the database: the real schemas run
// through @libsql/client, the same client library production uses.

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startDatabase } from '../checkout/database.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const visitsSchemaPath = resolve(here, '..', '..', 'features/analytics/adapters/turso/schema.sql')

export async function startShop({ withVisits = true } = {}) {
  const shop = await startDatabase()
  if (withVisits) {
    const text = readFileSync(visitsSchemaPath, 'utf8').replace(/--.*$/gm, '')
    for (const statement of text.split(';')) {
      const trimmed = statement.trim()
      if (trimmed) await shop.sql(trimmed)
    }
  }
  return { db: shop.db, sql: shop.sql }
}
