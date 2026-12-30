# Sang Logium

A complete online shop for high-end audio gear: 600+ products, search, filters, checkout, stock, orders and an
owner's panel. A portfolio project, designed, built and maintained solo over 18+ months.

**[Open the shop](https://sanglogium.com)** · **[Be the owner](https://sanglogium.com/demo/manager)** (demo panel, made-up data)

![The headphones page: filters on the left, products on the right](docs/features/products/listing.png)

## Try it in two minutes

1. **Buy something.** Put a product in the basket and check out. "Fill empty fields with test details" fills the address;
   the test card is 4242 4242 4242 4242, any future date, any three digits. Stripe runs in test mode, so no money moves.
2. **Be the owner.** The [owner's panel demo](https://sanglogium.com/demo/manager) has orders to send, stock counts and
   sales. Change anything: it stays in your tab.
3. **Read the hard part.** Start with the [checkout design](docs/features/checkout/README.md) and its
   [20 proofs](docs/features/checkout/proofs.md).

![The owner's panel: orders to send, with address, items and a field for the tracking number](docs/features/admin/orders.png)

## Checkout evidence

Checkout reserves stock in Turso before payment. On a webhook or retry, the shop checks Stripe before marking the order paid. The receipt reads Stripe independently of the order database. A daily sweep reconciles payments, checks the ledger and repairs stale storefront counts in Sanity.

- [Session save fails before payment](tests/checkout/wiring.test.ts#L509-L567). Retrying the Eris purchase produces one payment, one paid order and one charge entry. The receipt matches PLN 259 + 23.10 shipping = PLN 282.10, and the full receipt and admin order references match. Available stock falls from 41 to 40.
- [The redirect is lost after payment](tests/checkout/wiring.test.ts#L181-L204). A retry finds the original payment before the webhook arrives.
- [Twenty requests compete for one unit](tests/checkout/race.test.ts#L27-L55). Only one succeeds. Ten requests with the same retry key share one order.

See the [checkout design](docs/features/checkout/README.md) and [passing CI run on d1e2a13bf](https://github.com/munrhalls/sanglogium/actions/runs/52594549913). With Node 22, run `npm ci --legacy-peer-deps` then `npm run proof:checkout`.

These tests use real libSQL, simulated services and scripted shipping rates. On 30 December 2026 a real browser also bought one item against the live database, Stripe in test mode and live courier prices: PLN 259 + 24.33 shipping = PLN 283.33 on the page, in the order, in the ledger and at Stripe, and stock fell from 41 to 40. The app ran on a local Worker with Cloudflare's test keys for the robot check; the live site received Stripe's message. A second purchase after the order email was added got that email delivered.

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

**Email:** Resend (order, parcel, account and newsletter emails)

**Shipping:** AlleKurier (rate quoting)

**State & Forms:** Zustand · Zod

**Infrastructure:** Cloudflare Workers through OpenNext · GitHub Actions (build, type check and proofs on every pull request)

**Styling:** Tailwind CSS

