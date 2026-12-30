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

## How it works
- Pages `app/checkout/{address,shipping,payment,success}/page.tsx`; `app/checkout/page.tsx` redirects to `/checkout/address`. The address step saves the email too. For a signed-in buyer the route fills it in from the account (`getCheckoutContact` in the profile slice).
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
- Store: `adapters/turso/store.ts` over `schema.sql` and `shipments.sql`, the only writer of orders, stock and money (`DATABASE_URL`, `TURSO_AUTH_TOKEN`).
- Stock counts: after a sale, a rebuilt order or added units, `server.ts` writes the unsold count to the Sanity product (`stock`, `reservedStock` = 0) through `features/products/server.ts`; the daily sweep rewrites any that differ. Both fields are read-only in the Studio.
- Order email: when an order turns paid, `withPaidEmail` sends the buyer its lines, total and address through Resend, once; a failed email is logged and never fails the payment. An order rebuilt after a restore sends none.
- Environment: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `CHECKOUT_SECRET`, `CRON_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
## Set up once (before the first live purchase)
1. Schema: run `features/checkout/adapters/turso/schema.sql` once on the database `DATABASE_URL` names (`turso db shell <database> < features/checkout/adapters/turso/schema.sql`); a second run fails on purpose. Then run `shipments.sql` from the same folder the same way; a database made before it needs only that file.
2. Stock: one `addUnits(productId, stock)` per published Sanity product, stock 0 included (design.md §7, "Stock move"). Later the owner sets counts on `/manager/stock`.
3. Turnstile: a widget for the site's domain; its keys become `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
4. Stripe: a webhook endpoint at `https://<site>/api/webhooks/stripe` with exactly the 6 event types of design.md §7; its signing secret becomes `STRIPE_WEBHOOK_SECRET`.
5. Worker secrets (`npx wrangler secret put <NAME>`): the three above, and a random `CHECKOUT_SECRET` and `CRON_SECRET`.
6. Local development: in `.env.local`, Cloudflare's always-pass Turnstile keys (`TURNSTILE_SITE_KEY=1x00000000000000000000AA`, `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`) and any `CHECKOUT_SECRET`. Without `stripe listen` no events arrive; Pay, release and the sweep read Stripe themselves.
7. After a database restore: run the sweep at once (`GET /api/checkout/sweep` with `Authorization: Bearer <CRON_SECRET>`); it rebuilds paid orders from Stripe.

## Proofs
- `npm run proof:checkout`: proofs 0–19 ([proofs.md](proofs.md)).
- The same script runs the address and shipping step proofs (`save`, `rates`, `basket` in `tests/checkout/`).

## Design
- [audit.md](audit.md): the product-owner audit: 14 questions, ratings, every attack found and what fixed it.
- [design.md](design.md): orders, payments, the ledger and stock in the Turso database; payment in Stripe's embedded Payment Element.
- [proofs.md](proofs.md): its 20 yes/no proofs (0–19), written before the build.

## Build order
One pull request each, in this order; each starts only after the one before is merged.
1. One plan (PR 337), redone for the app's existing Turso database (PR 340). (done)
2. Proof harness: the stand-ins and proof 0, which passes (PR 338). Its PGlite database is replaced in step 3. (done)
3. Build: the in-process database harness, `schema.sql`, the store, the ports and the commands; then the fixture and proofs 1–16, written from proofs.md alone. Proofs 0–16 pass, and CI runs them on every pull request. (done)
4. Wiring: the Stripe, Turnstile and Sanity adapters, `server.ts`, the routes, the Payment Element before the PaymentIntent, the email field (code done; provisioning follows). The agent applies the schema, sets up Turnstile, the secrets and Stripe's 6 webhook events, and moves the stock once; one live test purchase.
5. Cleanup: remove what the new checkout replaced. (done)

## Done looks like
- Anyone runs `npm run proof:checkout` with no setup and reads 20 yes answers, each with why it cannot lie, then the step proofs pass.
- CI shows the same on every pull request.
- On the live site, a Stripe test card buys an item and its order is paid, with one charge row in the ledger.
