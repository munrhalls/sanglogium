[Next: Cart](../basket/README.md)
# Checkout system
A checkout over address, shipping, payment and success pages: card payment by a server-made Stripe PaymentIntent; orders, stock and the ledger in the app's Turso database. Its code is in place; it runs once the schema, secrets and stock are provisioned (build order, step 4).

## Architecture
```mermaid
flowchart LR
  A[Basket] --> B[Address and shipping]
  B --> C[Payment page]
  C -->|Pay| D[(Turso: hold and order)]
  D --> E[Stripe PaymentIntent]
  E -->|signed webhook| D
  D -->|unsold counts| F[Sanity]
```

## How it works today
- Pages `app/checkout/{address,shipping,payment,success}/page.tsx`; `app/checkout/page.tsx` redirects to `/checkout/address`. The address step saves the email too.
- State lives in the iron-session cookie `checkout_session` (httpOnly, 1 hour); it holds `orderId` and `completedOrderId`.
- Payment page: Stripe's Payment Element (card, no PaymentIntent yet) and a Turnstile widget. Pay sends a token, the shown total and an `idemKey` kept in the tab.
- Success page: reads Stripe and Sanity, never the database; then `finishCheckoutAction` empties the basket.
- Routes, each one `features/checkout/server.ts` call:

| Route | Function | Gate |
|---|---|---|
| `POST /api/checkout/orders` | `checkoutPay` | request and session complete, `CHECKOUT_SECRET`, Turnstile |
| `POST /api/webhooks/stripe` | `checkoutStripeEvent` | Stripe signature |
| `GET /api/checkout/sweep` (daily cron) | `checkoutSweep` | `CRON_SECRET` |

- `getReceipt` in `server.ts` serves the success page.
- Store: `adapters/turso/store.ts` over `schema.sql`, the only writer of orders, stock and money (`DATABASE_URL`, `TURSO_AUTH_TOKEN`).
- Stock counts: after a sale, a rebuilt order or added units, `server.ts` writes the unsold count to the Sanity product (`stock`, `reservedStock` = 0) through `features/products/server.ts`; the daily sweep rewrites any that differ. Both fields are read-only in the Studio.
- Environment: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `CHECKOUT_SECRET`, `CRON_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- The old flow's files (`createPaymentIntent`, `handlePaymentReturn`, `handlePaymentWebhook`, `sweepPaidPayments`, the Sanity order write) are still in the tree; no page or webhook uses them. Step 5 deletes them.

## Proofs
- `npm run proof:checkout-sql`: proofs 0–16 of the new core ([proofs.md](proofs.md)).
- [proof-book.md](proof-book.md) and `npm run proof:checkout`: the old flow's proofs; step 5 deletes them.
- The other sentence tests in `tests/checkout/` read the old flow's code and pages. Run one with `node --experimental-strip-types tests/checkout/<name>.test.ts`.

## Design
- [design.md](design.md): orders, payments, the ledger and stock in the Turso database; payment in Stripe's embedded Payment Element.
- [proofs.md](proofs.md): its 17 yes/no proofs (0–16), written before the build.

## Build order
One pull request each, in this order; each starts only after the one before is merged.
1. One plan (PR 337), redone for the app's existing Turso database (PR 340). (done)
2. Proof harness: the stand-ins and proof 0, which passes (PR 338). Its PGlite database is replaced in step 3. (done)
3. Build: the in-process database harness, `schema.sql`, the store, the ports and the commands; then the fixture and proofs 1–16, written from proofs.md alone. Proofs 0–16 pass, and CI runs them on every pull request. (done)
4. Wiring: the Stripe, Turnstile and Sanity adapters, `server.ts`, the routes, the Payment Element before the PaymentIntent, the email field (code done; provisioning follows). The agent applies the schema, sets up Turnstile, the secrets and Stripe's 6 webhook events, and moves the stock once; one live test purchase.
5. Cleanup: delete the old flow, `proof-book.md`, its sentence tests and its CI job.

## Done looks like
- Anyone runs `npm run proof:checkout-sql` with no setup and reads 17 yes answers, each with why it cannot lie.
- CI shows the same on every pull request.
- On the live site, a Stripe test card buys an item and its order is paid, with one charge row in the ledger.
