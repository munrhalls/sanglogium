# Sang Logium

E-commerce platform for high-end audio gear, built and maintained solo over
18+ months.

🔗 Live: https://www.sanglogium.com

## Checkout evidence

Turso reserves stock before payment. Stripe confirms the order through a webhook, or through a retry if the redirect is lost. An independent Stripe receipt and a daily reconciliation check the ledger. Sanity storefront counts are checked too. The proofs run on real libSQL with a simulated bank, catalogue, bot check and scripted rates.

- [Failed session save before payment, Eris PLN 259 + 23.10 = 282.10, one payment, paid order and charge entry, receipt matched, free stock 41 to 40](tests/checkout/wiring.test.ts#L498-L552)
- [Lost redirect after payment, before webhook](tests/checkout/wiring.test.ts#L175-L198)
- [20 simultaneous reservations for last unit, 10 same-key requests](tests/checkout/race.test.ts#L27-L55)

Design and proof map: [checkout feature docs](docs/features/checkout/README.md). CI run: [52594549913 on main d1e2a13bf](https://github.com/munrhalls/sanglogium/actions/runs/52594549913).

Run locally with Node 22: `npm ci --legacy-peer-deps`, then `npm run proof:checkout`.

A browser purchase with connected services remains unverified.

## Features

- Custom checkout flow with Stripe Payment Intents
- Custom authentication system (Better Auth)
- Catalogue of 600+ products with admin and marketing management panels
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

