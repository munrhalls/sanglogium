// Lets the address and shipping step proofs load the shop's modules without a Next
// server: server-only has no behavior here, and next/navigation resolves to its file.
// Everything else falls through to tools/alias-loader.mjs, which must be imported
// before this file.

import { existsSync, realpathSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../..')
const empty = pathToFileURL(path.join(here, 'empty.mjs')).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: empty, shortCircuit: true }
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      // Node ESM does not add .js. Next's navigation entry is that file.
      const candidate = path.join(repoRoot, 'node_modules', `${specifier}.js`)
      if (error?.code === 'ERR_MODULE_NOT_FOUND' && existsSync(candidate)) {
        return { url: pathToFileURL(realpathSync(candidate)).href, shortCircuit: true }
      }
      throw error
    }
  },
})
