# Sang Logium

E-commerce platform for high-end audio gear, built and maintained solo over
18+ months.

🔗 Live: https://www.sanglogium.com

## Checkout evidence

Checkout reserves stock in Turso before payment. On a webhook or retry, the shop checks Stripe before marking the order paid. The receipt reads Stripe independently of the order database. A daily sweep reconciles payments, checks the ledger and repairs stale storefront counts in Sanity.

- [Session save fails before payment](tests/checkout/wiring.test.ts#L509-L567). Retrying the Eris purchase produces one payment, one paid order and one charge entry. The receipt matches PLN 259 + 23.10 shipping = PLN 282.10, and the full receipt and admin order references match. Available stock falls from 41 to 40.
- [The redirect is lost after payment](tests/checkout/wiring.test.ts#L181-L204). A retry finds the original payment before the webhook arrives.
- [Twenty requests compete for one unit](tests/checkout/race.test.ts#L27-L55). Only one succeeds. Ten requests with the same retry key share one order.

See the [checkout design](docs/features/checkout/README.md) and [passing CI run on d1e2a13bf](https://github.com/munrhalls/sanglogium/actions/runs/52594549913). With Node 22, run `npm ci --legacy-peer-deps` then `npm run proof:checkout`.

These tests use real libSQL, simulated services and scripted shipping rates. A browser purchase with connected services remains unverified.

## Features

- Custom checkout flow with Stripe Payment Intents
- Custom authentication system (Better Auth)
- Catalogue of 600+ products with admin and marketing management panels
- Owner's panel behind two-factor sign-in: orders to send with tracking emails, stock counts, payments that lost their
  order, sales and visitors ([pictures and rules](docs/features/admin/README.md))
- AI-assisted development workflow: PR checkboxes → architect → runner → parallel
  Devin executors, each ending in a human-verify checkbox on the PR

## Tech Stack

**Framework & Language:** Next.js 15 (App Router) · React 19 · TypeScript

**CMS & Data:** Sanity v3 · Turso (libsql — checkout orders, inventory and ledger, plus auth)

**Payments:** Stripe (Payment Intents, Embedded Elements)

**Auth & Session:** Better Auth (Kysely adapter) · iron-session (encrypted checkout cookies)

**Email:** Resend (newsletter & auth emails)

**Shipping:** AlleKurier (rate quoting)

**State & Forms:** Zustand · Zod

**Infrastructure:** Sentry (error monitoring & tracing)

**Styling:** Tailwind CSS

