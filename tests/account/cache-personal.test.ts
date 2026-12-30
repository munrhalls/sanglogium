// Can a cache between the shop and Anna keep a page or an answer that depends on
// who is signed in?
//
// Cannot lie: Next's own path matcher reads the real rules in next.config.ts, the
// later rule winning as in Next, and it still finds the home page cacheable.

import { createRequire } from 'node:module'
import { prove } from './shop.test.ts'

const require = createRequire(import.meta.url)
const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match')
const { modifyRouteRegex } = require('next/dist/lib/redirect-status')

const PERSONAL = [
  '/account', '/account/orders', '/account/orders/SL-1001', '/account/addresses', '/account/wishlist',
  '/api/account/export', '/api/auth/get-session', '/api/auth/delete-user/callback',
  '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/verify-email', '/checkout', '/checkout/confirmation',
]

prove('Can a cache between the shop and Anna keep a page or an answer that depends on who is signed in?', 'no', async () => {
  const { default: config } = await import('@/next.config.ts')
  const rules = await config.headers()
  const cacheControl = (address) => rules
    .filter((rule) => getPathMatch(rule.source, { strict: true, removeUnnamedParams: true, regexModifier: (regex) => modifyRouteRegex(regex, undefined) })(address))
    .flatMap((rule) => rule.headers).filter((header) => header.key.toLowerCase() === 'cache-control').at(-1)?.value ?? ''
  if (!cacheControl('/').includes('public')) throw new Error('control: the home page is not found cacheable')
  const kept = PERSONAL.filter((address) => !/no-store/.test(cacheControl(address)) || /public|s-maxage/.test(cacheControl(address)))
  return kept.length ? `it may keep ${kept.join(', ')}` : null
})
