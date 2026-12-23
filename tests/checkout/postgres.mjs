// Checkout proofs: a fresh in-memory Postgres for each test, run in this process by PGlite.
// It is real Postgres running the real features/checkout/adapters/neon/schema.sql.
// Nothing stands in for the database; only outside systems are stood in for, in stand-ins.mjs.

import { PGlite } from '@electric-sql/pglite'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const schemaPath = resolve(here, '..', '..', 'features/checkout/adapters/neon/schema.sql')

export async function startDatabase() {
  if (!existsSync(schemaPath)) {
    throw new Error('schema not built yet: features/checkout/adapters/neon/schema.sql')
  }
  const db = new PGlite()
  await db.exec(readFileSync(schemaPath, 'utf8'))

  let count = 0
  async function sql(text, params = []) {
    count += 1
    return (await db.query(text, params)).rows
  }
  function statements() {
    return count
  }
  return { sql, statements }
}
