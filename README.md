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

**[Trace one interrupted purchase](https://github.com/munrhalls/sanglogium/blob/8a77c39bede8ce16865467d901be5e4899ffadbc/tests/checkout/wiring.test.ts#L563-L620)** — Saving the checkout session fails. The buyer retries and the server processes the payment result twice. The receipt and the owner’s order agree on PLN 282.10. The ledger has one charge and stock falls from 41 to 40. This automated example uses libSQL with simulated services.

![The owner's panel: orders to send, with address, items and a field for the tracking number](docs/features/admin/orders.png)

## The checkout: one order, one charge, no unit sold twice

[![Checkout proof](https://github.com/munrhalls/sanglogium/actions/workflows/checkout-proof.yml/badge.svg?branch=main)](https://github.com/munrhalls/sanglogium/actions/workflows/checkout-proof.yml)

```mermaid
flowchart LR
  A[Buyer presses Pay] --> B[Order saved,<br/>units held]
  B --> C[Buyer pays<br/>at Stripe]
  C --> D{Server asks Stripe:<br/>paid?}
  D -->|yes| E[Order paid,<br/>charge recorded]
  D -->|canceled| F[Units go back<br/>on sale]
  D -->|no answer| G[Units stay held]
```

| What goes wrong | What happens | Proof |
|---|---|---|
| 20 buyers want the last unit at once | 1 gets it, 19 are refused | [race](tests/checkout/race.test.ts) |
| The connection drops and the buyer pays again | Same order, same payment, one charge | [pay](tests/checkout/pay.test.ts) |
| Someone fakes a "paid" message | Refused; only Stripe's own record counts | [gates](tests/checkout/gates.test.ts) |
| The database loses a paid order | Rebuilt from Stripe by the daily check | [housekeeping](tests/checkout/housekeeping.test.ts) |

The proofs run on every pull request, on a real libSQL database with stand-ins for Stripe and the other services. To run them: Node 22,
`npm ci --legacy-peer-deps`, then `npm run proof:checkout`. **[How the checkout works](docs/features/checkout/README.md)**

On 30 December 2026 a real browser also bought one item against the live database, Stripe in test mode and live courier prices:
PLN 259 + 24.33 shipping = PLN 283.33 on the page, in the order, in the ledger and at Stripe, and stock fell from 41 to 40.
The app ran on a local Worker with Cloudflare's test keys for the robot check.

## Storefront performance

[20.2% less homepage JavaScript in builds without browser monitoring](docs/features/performance/README.md).
The homepage went from 357,634 to 285,283 bytes when its referenced scripts were compressed individually with gzip.
The comparison covers two archived builds. Page load time and real visitor experience remain unmeasured for this change.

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

