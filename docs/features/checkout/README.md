[Next: Cart](../basket/README.md)
# Checkout system
Checkout flow over address, shipping, payment and success pages that keeps its state in a cookie session, takes payment through Stripe and writes the order to Sanity.

## Architecture
```mermaid
flowchart LR
  A[Basket] --> B[Address and shipping]
  B --> C[Payment page]
  C --> D[Stripe]
  D -->|browser return| E[Order and stock]
  D -->|signed webhook| E
```

## How it works
- Pages `app/checkout/{address,shipping,payment,success}/page.tsx`; `app/checkout/page.tsx` redirects to `/checkout/address`.
- State lives in the iron-session cookie `checkout_session` (httpOnly, 1 hour) in `features/checkout/adapters/iron-session/checkoutSession.ts`; it throws if `SESSION_SECRET` is unset.
- `features/checkout/actions/saveAddressAction.ts` saves the address only when `checkAddress` returns `ACCEPT` and clears the saved shipping choice; `saveShippingAction.ts` saves the shipping choice.
- `features/checkout/commands/createPaymentIntent.ts` recomputes the total from Sanity unit prices, the session quantities and the session shipping cost, then creates or updates the Stripe intent (currency `pln`, `features/checkout/adapters/stripe/client.ts`). The client total is range-checked and then ignored.
- Two paths place the order: `features/checkout/commands/handlePaymentReturn.ts` (browser return to `/api/checkout/return`; it asks Stripe for the status and the payment id must match the session) and `features/checkout/commands/handlePaymentWebhook.ts` (`/api/webhooks/stripe`, signature checked, 500 on order failure).
- `features/order/adapters/sanity/createOrderFromPayment.ts` skips an existing order, then creates `order_<paymentIntentId>` and decrements stock in one Sanity transaction; `features/checkout/commands/placeOrderFromPayment.ts` then sends the confirmation email.

## Proofs
- [proof-book.md](proof-book.md): the current flow's proof book, each money, goods or failure risk with its proof line. The new checkout's build deletes it with that flow.
- Run all of it with `npm run proof:checkout`. Exit 0 means every line passed, 1 means the shop failed a line, 2 means the proof itself broke. CI runs it on every pull request and every push to main.
- The other files in `tests/checkout/` each prove one customer-visible sentence (wording, dates, phone, redirects). Run one with `node --experimental-strip-types tests/checkout/<name>.test.ts`.
## Design
- [design.md](design.md): the new checkout. Orders, payments, the ledger and stock in Neon Postgres (free); payment by a server-made PaymentIntent in Stripe's embedded Payment Element.
- [proofs.md](proofs.md): its 17 yes/no proofs, written before the build.

## Build order
One pull request each, in this order; each starts only after the one before is merged.
1. One plan: a single design, matched to Cloudflare Workers, with a race proof. (done)
2. Red proofs: the in-process Postgres (PGlite), the stand-ins, the fixture and proofs 0–15. Proof 0 passes; 1–15 fail. Needs the owner to install `@electric-sql/pglite` as a dev dependency.
3. Database: `schema.sql` and `store.ts`. The SQL-level proofs pass, and proof 16 runs in CI against a Postgres service. Needs `pg` as a dev dependency.
4. Commands and the Stripe and Turnstile adapters: proofs 0–15 pass; CI runs `proof:checkout-sql` on every pull request.
5. Wiring: routes, the Payment Element before the PaymentIntent, Turnstile, the email field. The owner sets up Neon, Turnstile, the secrets and Stripe's 7 webhook events; stock moves out of Sanity once; one live test purchase.
6. Cleanup: delete the old flow, `proof-book.md`, its sentence tests and its CI job.

## Done looks like
- Anyone runs `npm run proof:checkout-sql` with no setup and reads 16 yes answers, each with why it cannot lie.
- CI shows the same, plus proof 16 on real concurrent connections.
- On the live site, a Stripe test card buys an item and its order is paid, with one charge row in the ledger.
