// Checkout proofs: a fresh libSQL database for each test, run in this process through @libsql/client,
// the same client library production uses (in memory instead of over HTTP).
// It runs the real schema.sql and shipments.sql of features/checkout/adapters/turso. Nothing stands in for the database;
// only outside systems are stood in for, in stand-ins.mjs.
// Foreign keys are off, so a yes shows the schema's own rules keep stock and money right (production may run either way).

import { createClient } from '@libsql/client'
import { readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const here = dirname(fileURLToPath(import.meta.url))
const turso = resolve(here, '..', '..', 'features/checkout/adapters/turso')

// Both files, in the order the live database runs them.
function schema() {
  return ['schema.sql', 'shipments.sql']
    .map((name) => {
      const file = join(turso, name)
      if (!existsSync(file)) throw new Error(`schema not built yet: features/checkout/adapters/turso/${name}`)
      return readFileSync(file, 'utf8')
    })
    .join('\n')
}

// Rows as plain objects, keyed by column name.
function plain(result) {
  return result.rows.map((row) => Object.fromEntries(result.columns.map((c, i) => [c, row[i]])))
}

export async function startDatabase() {
  const client = createClient({ url: ':memory:' })
  await client.execute('pragma foreign_keys = off')
  await client.executeMultiple(schema())

  let count = 0
  const db = {
    execute(s) {
      count += 1
      return client.execute(s)
    },
    batch(s, mode) {
      count += 1
      return client.batch(s, mode)
    },
  }
  async function sql(text, args = []) {
    count += 1
    return plain(await client.execute({ sql: text, args }))
  }
  function statements() {
    return count
  }
  return { db, sql, statements }
}

export async function startSharedDatabase(n) {
  const file = join(tmpdir(), 'checkout-proof-' + randomUUID() + '.db')
  const first = createClient({ url: 'file:' + file })
  await first.execute('pragma foreign_keys = off')
  await first.executeMultiple(schema())
  const dbs = await Promise.all(
    Array.from({ length: n }, async () => {
      const client = createClient({ url: 'file:' + file })
      await client.execute('pragma foreign_keys = off')
      return client
    }),
  )
  async function sql(text, args = []) {
    return plain(await first.execute({ sql: text, args }))
  }
  return { dbs, sql }
}
