[Back: Checkout](README.md)
# Checkout system — design

Status: locked by the owner on 2026-12-03; gaps closed on 2026-12-04 at the owner's word. It changes only on the owner's word.
Scope: a buyer's basket becomes a paid order the owner can ship. Boutique audio shop, PLN, card, Stripe test mode, $0 running cost. This replaces how checkout stores orders, holds stock and takes payment. Kept as they are: the shipping step, the address step (it gains an email field, §13), the signed session cookie, the AlleKurier shipping quote, product content and prices in Sanity. Out, each a later step: page looks, emails, account order history, an owner page.
Proofs: [proofs.md](proofs.md).

Marks: [V] checked in the provider's docs on 2026-12-03 · [C] a choice the owner may change · unmarked = follows from logic or arithmetic.

## 1. Requirements

Forced by logic:
1. Never sell more units than exist.
2. Every successful charge has an order holding everything needed to ship it: items, amounts, name, address, phone, email, shipping method.
3. At most one successful charge per order.
4. The buyer pays exactly the total the server computed from its own prices, and that is the total the buyer was shown.
5. An order is paid only when the server reads a succeeded PaymentIntent from Stripe. Anything from the browser can be forged.
6. An unknown payment outcome is never treated as failed. Units stay held until the payment can no longer happen; otherwise a late payment buys a unit already sold to someone else.
7. Card data reaches only Stripe.
8. $0 running cost.
9. No anonymous request may wake the database at will. Kept awake, the free database runs out of the month's compute on day 17 and checkout stops until the next month (§2).

The owner's choices: Stripe PaymentIntent created by the server and paid in Stripe's embedded Payment Element (no hosted page); Neon Postgres, separate from Sanity, holds orders, payments, the ledger and stock; card first; the agent moves today's stock out of Sanity once.

| # | Met by |
|---|---|
| 1 | A hold is `free = free - qty where free >= qty` with `CHECK (free >= 0)`. Units return only when the payment can no longer happen: Stripe confirmed the cancel, or no PaymentIntent was ever handed out. |
| 2 | The order is saved before its PaymentIntent exists. The PaymentIntent carries the whole order, so housekeeping rebuilds a lost order from Stripe. |
| 3 | One PaymentIntent per order (unique column); a PaymentIntent succeeds at most once. |
| 4 | The browser sends only the total it showed. The server reads prices from Sanity and the shipping quote from the signed session, computes the total in the hold's transaction, refuses a mismatch and sets the PaymentIntent amount. |
| 5 | Only `sync`, which reads Stripe, calls `mark_paid`. A Stripe event only makes it read; a browser saying "paid" only empties its own basket. |
| 6 | `release` and a basket change cancel at Stripe first; only a confirmed cancel frees units; no answer keeps them held. |
| 7 | Stripe's Payment Element iframe; no request or table of ours has a card field. |
| 8 | Free plans only (§2). |
| 9 | Pay needs a bot check, Stripe's events a signature, housekeeping a secret, each checked before the database (§6). The storefront reads a cached stock list, refreshed only after a sale or a stock change. |

## 2. Scale

Free-plan ceilings [V]:
- Neon Free: 100 CU-hours a month, at least 0.25 CU while awake, sleeps after 5 idle minutes; going over suspends the database until the next month.
  - Awake all month: 0.25 × 720 h = 180 CU-h, so the quota ends on day 17.
  - A lone checkout keeps it awake for its own few minutes plus 5 idle ones, ≈ 0.03 CU-h: about 3,000 a month, ~100 a day. Checkouts close together share one wake. The daily housekeeping adds one wake a day.
- Cloudflare Workers Paid (already paid, $0 extra): 10M requests a month included; past that Cloudflare bills per million. A checkout makes about 5 requests, so storefront traffic reaches this first.
- Turnstile Free: unlimited challenges, up to 20 widgets.
- Stripe test mode: nothing is charged.

| Per checkout | Database | Stripe | Sanity |
|---|---|---|---|
| Storefront | none; one read after each sale or stock change | none | as today |
| Pay | 2–4 calls | 1 create; +1 cancel when the basket changed | 1 read |
| After paying | none | 1 read, by the browser | none |
| Each Stripe event | 1–2 calls, +1 per new money movement | ≤ 4 reads | none |

A drop, e.g. 1,000 buyers in one minute for 10 units: at most 10 holds succeed and at most 10 PaymentIntents are created, whatever the arrival rate. Every other Pay runs one update that matches no row, so it holds no stock lock.

Verdict: one Next.js app on Cloudflare Workers and one Neon Postgres. Speed never limits this shop; the free compute does, at ~100 lone checkouts a day, far above a boutique's order count.

## 3. Parts

| Part | Needed because | Cost |
|---|---|---|
| Next.js app on Cloudflare Workers (OpenNext) | pages, the checkout API, the daily cron | $0 extra |
| Neon Postgres Free | one transaction holds stock, order and total together | $0 [V] |
| Stripe | takes the card, moves the money | $0 in test mode |
| Cloudflare Turnstile | a bot check before the only anonymous write | $0 [V] |
| Workers rate-limiting binding, one rule | stops one-IP floods before the database | $0 |

Kept from today: Sanity (product content, prices, titles), AlleKurier (the shipping quote), the iron-session cookie (checkout state), the Worker's cron trigger (`0 4 * * *` in `wrangler.jsonc`, calls `/api/checkout/sweep`), Sentry (records route errors).

The app talks to Neon over Neon's HTTP driver. Each database step is one SQL function call, which is one transaction, so there is no connection pool to exhaust. Neon and the functions run in the same region [C: Frankfurt].

Not used, because no requirement needs them: queue, cache server, second database, email service, backup copies (§8).

The owner sets up once: a Neon Free project in Frankfurt with a role `checkout_app`, whose connection string is `CHECKOUT_DATABASE_URL`, and `schema.sql` run once in Neon's SQL editor; a Turnstile widget (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`; local development uses Cloudflare's always-pass test keys); a random `CHECKOUT_SECRET`; the 7 event types on Stripe's webhook endpoint (§7); the rate-limit rule (§6).

## 4. Data

All money is integer grosz, PLN only. The §5 functions run as the schema's owner (SECURITY DEFINER, fixed search_path). The app's role, `checkout_app`, may only EXECUTE them, so no row is written any other way and ledger rows are never changed or deleted.

```sql
offers (
  id       text primary key,                 -- Sanity product id
  free     int  not null check (free >= 0),  -- units anyone can hold now
  received int  not null                     -- units the owner added (net), plus units a rebuilt order took that weren't free
)

orders (
  id           uuid primary key default gen_random_uuid(),
  idem_key     uuid,                                   -- the Pay request's key; null on orders rebuilt from Stripe
  request_hash text,                                   -- hash of the lines (sorted), contact, address, shipping and shown total; null on rebuilt orders
  state        text not null check (state in ('awaiting_payment', 'paid', 'expired')),
  hold_until   timestamptz not null,
  ip_hash      text,                                   -- only while awaiting_payment
  email text, name text, phone text, ship_to jsonb,    -- erased at expiry
  ship_method  text not null,
  items_grosz  int not null check (items_grosz > 0),
  ship_grosz   int not null check (ship_grosz >= 0),
  total_grosz  int not null check (total_grosz = items_grosz + ship_grosz),
  stripe_pi    text unique,
  created_at   timestamptz not null, paid_at timestamptz, expired_at timestamptz,
  check (state = 'expired' or (email, name, phone, ship_to) is not null)
)
unique index on orders (idem_key) where state <> 'expired'   -- one live order per key; an expired order frees its key

order_lines (
  order_id   uuid not null references orders,
  offer_id   text not null references offers,
  title      text not null,
  unit_grosz int  not null check (unit_grosz > 0),
  qty        int  not null check (qty between 1 and 5),
  primary key (order_id, offer_id)
)

money (                                              -- one row per money movement at Stripe
  id           bigint generated always as identity primary key,
  order_id     uuid not null references orders,
  kind         text not null check (kind in ('charge', 'refund', 'refund_failed', 'dispute')),
  amount_grosz int  not null,                        -- + in, - out
  stripe_id    text not null,                        -- charge, refund or dispute balance-transaction id
  at           timestamptz not null,
  unique (stripe_id, kind)
)
```

Per offer: received = free + held (lines of awaiting_payment orders) + sold (lines of paid orders).

## 5. Database functions: the only write path

The caller passes every time in (`now`, `at`), so the same calls give the same result. Functions and reads return only int, boolean, text, uuid or jsonb, with times inside jsonb as epoch ms, so the in-proof database and Neon's driver hand the app the same values.

| Function | Does | Safe to repeat because |
|---|---|---|
| `reserve(p jsonb) → jsonb` | hold + order, all or nothing (below) | `idem_key` |
| `attach_pi(order_id, pi) → boolean` | saves the PaymentIntent id, only while awaiting_payment; false if another id is already there | sets only if empty or equal |
| `mark_paid(order_id, charge_id, amount, at) → text` | awaiting_payment → paid, drops `ip_hash`, writes the charge row; returns `'paid'` or `'already'`; raises on an expired order or an amount other than the total | conditional move; unique row |
| `mark_expired(order_id, at) → boolean` | awaiting_payment → expired; units back to `free`; erases email, name, phone, ship_to, ip_hash | conditional move |
| `record_money(order_id, kind, amount, stripe_id, at) → boolean` | one ledger row; false if it was already there | unique `(stripe_id, kind)` |
| `rebuild_paid(p jsonb) → jsonb` | a paid order from Stripe's copy (below) | the order id and `stripe_pi` are unique: a repeat raises and changes nothing |
| `add_units(offer_id, n) → int` | creates the offer if new; `free += n`, `received += n`; n may be negative; returns `free` | the CHECK refuses removing held or sold units; a sale at the same moment can't be lost |

Reads: `stock()` (per offer: unsold = free + held), `order_view(order_id)`, `order_by_pi(pi)`, `ended_holds(now)` (awaiting_payment whose hold ended), `checks()` (one line per broken rule: `charge <order id>` when a paid order lacks exactly one charge row equal to its total; `stock <offer id>` when received ≠ free + held + sold).

`reserve` takes `{ idem_key, request_hash, ip_hash, lines: [{ offer_id, qty, title, unit_grosz }], email, name, phone, ship_to, ship_method, ship_grosz, expected_total, replaces, now }` and returns `{ ok: true, order_id, total, hold_until }` or `{ ok: false, reason, total?, held_until?, ended? }`. Reasons: `key_reused`, `paid_already`, `too_many_holds`, `too_many_units`, `unknown_offer`, `sold`, `held`, `total_changed`. One transaction:
1. Lock the IP hash, so one buyer's requests run one after the other: a double click gets one order.
2. A live order (not expired) with this `idem_key`: same `request_hash` → awaiting_payment: return it as ok; paid: `paid_already`. Different hash → `key_reused`. An expired order frees its key.
3. `replaces` given (its PaymentIntent already canceled at Stripe, or it never had one) → `mark_expired` it first, so its units pass to the new order with no gap.
4. 3 open holds on this IP hash already [C] → `too_many_holds` (open = awaiting_payment and `hold_until` > now).
5. More than 5 units in all [C] → `too_many_units`. Lines in offer-id order (one lock order everywhere, so no deadlocks), each: `update offers set free = free - qty where id = … and free >= qty`. If a line misses, undo all and answer, judging every line: an offer that doesn't exist → `unknown_offer`; else a line whose free + held < qty (releasing every hold wouldn't be enough) → `sold`; else `held`, with `held_until` (when the last live hold on a missing line ends) and `ended` (the awaiting orders on missing lines whose hold ended).
6. total = Σ unit × qty + ship_grosz. Differs from `expected_total` → undo, `total_changed` with the new total.
7. Insert the order and its lines; `hold_until` = now + 15 min [C].

`rebuild_paid` takes `{ order_id, stripe_pi, charge_id, amount, lines: [{ offer_id, qty, unit_grosz, title }], email, name, phone, ship_to, ship_method, ship_grosz, created, now }` and returns `{ short: [{ offer_id, units }] }`. One transaction: raise if the amount isn't items + shipping; insert the order as paid, with no `idem_key`, `request_hash` or `ip_hash`, `created_at` and `hold_until` = created, `paid_at` = now; insert its lines and its charge row. Each line takes its units from `free` as far as they go and adds the rest to `received` (an unknown offer is created with nothing free); those added units are its `short`.

## 6. Routes and gates

| Route | Gate, needs no database | Then |
|---|---|---|
| `POST /api/checkout/orders` | Turnstile token, verified with Cloudflare; fails closed [C] | pay (§7) |
| `POST /api/webhooks/stripe` (today's path) | Stripe signature | sync |
| `GET /api/checkout/sweep` (today's path, the Worker's daily cron) | `CRON_SECRET` bearer | housekeeping |
| storefront stock | none | the cached `stock()` list: one list, no parameters, so nobody can force a miss; the database is read only after a refresh. If that read fails, items show as available and Pay decides. |

No other route reaches the database: after paying, the page learns the outcome from Stripe and the server writes only the session (§7). `CHECKOUT_SECRET` keys the IP hashes. Rate-limit rule [C]: per IP, 20 requests a minute to `/api/checkout/*`.

## 7. Flows

**Pay**
1. Browser: the payment step shows the items (Sanity prices), the shipping quote and the total; the card is typed into the Payment Element, which has no PaymentIntent yet. On Pay: `elements.submit()`, then `POST /api/checkout/orders` with a fresh Turnstile token, the total shown and an `idem_key` kept in the tab: reused on retry, new whenever the basket or total changes. Basket, email, name (first and last), phone, address and shipping quote come from the signed session.
2. Server: Turnstile fails → `bot`; nothing else runs.
3. The session holds an open order with another `idem_key` (the buyer changed something): cancel its PaymentIntent as `release` does (none → nothing to cancel), but leave the expiring to `reserve`. Canceled → `reserve` expires that order and hands its units on in the same transaction (`replaces`). Succeeded → sync it, `paid_already`. Processing → `processing`. Anything else, or no answer → `bank_unavailable`. Those three end the Pay with no new order.
4. Read prices and titles from Sanity; a product missing or without a valid price → `no_price`. `reserve`. Refused `held` with ended holds → `release` each, then `reserve` once more; that answer stands.
5. Order without a PaymentIntent → create one: idempotency key = order id; amount = total; PLN; card; 3DS requested [C]; metadata as in §13; shipping; receipt_email. Then `attach_pi`. Order with one → read it for its client secret. No answer from Stripe → `bank_unavailable`; a retry carries on.
6. Save the order id in the session; return total, client secret and `hold_until`.
7. Browser: `stripe.confirmPayment` (redirects only when the bank needs it), then shows the outcome Stripe gives it (after a redirect, `retrievePaymentIntent`). Succeeded → the server empties the basket and forgets the order: a session write that reaches neither the database nor Stripe. The order becomes paid through sync: its event, or later a Pay, a release or housekeeping.

**sync(payment)**: read the PaymentIntent with its charges, refunds and disputes. One without `order_id` in its metadata is not ours (made in the dashboard or by the old flow): ignore it. Otherwise find the order by PaymentIntent id or by that `order_id`; none → error (housekeeping rebuilds it).
- succeeded → `mark_paid` (the currency must be PLN; the function checks amount and state).
- canceled → `mark_expired`.
- 5 failed charges [C] → `release`.
- otherwise nothing.
- every refund and dispute money movement → `record_money`.

**release(order)**
- No PaymentIntent → `mark_expired`. Safe: a PaymentIntent not yet saved never had its client secret sent, so nobody can pay it.
- Otherwise cancel it at Stripe (idempotency key `cancel-<order id>`). Canceled → `mark_expired`. On any error, read it: succeeded → sync; canceled → `mark_expired`; anything else (processing, no answer) → units stay held until the next try.
- Runs when a Pay is refused by ended holds, after 5 failed charges, and in housekeeping. No timer frees units.

Stripe cancels a PaymentIntent in requires_payment_method, requires_confirmation, requires_action, requires_capture and rarely processing; after that "no additional charges are made by the PaymentIntent and any operations on the PaymentIntent fail with an error" [V]. That is what makes `release` safe.

**Stripe events**: 7 types: payment_intent.succeeded, .payment_failed, .canceled; charge.refunded, charge.refund.updated, charge.dispute.funds_withdrawn, .funds_reinstated. Stripe's webhook endpoint subscribes to exactly these. Check the signature, sync that PaymentIntent, answer 200; an error answers 500 so Stripe retries. The event only triggers a fresh read, so lost, repeated, reordered or early events do no harm.

**Housekeeping** (daily by the Worker's cron; run it at once after a database restore):
1. `release` every order in `ended_holds(now)`. This also finds payments whose events were lost.
2. Stripe's lists of the last 30 days: each succeeded PaymentIntent with an `order_id`: no such order → `rebuild_paid`, titles from Sanity (a product no longer there gets its id as title); an order not yet paid → sync. Each refund or dispute missing from the ledger → sync its PaymentIntent.
3. `checks()`.

Findings, in this order: per rebuilt order, `rebuilt <order id>`, then `short <offer id> <units>` per offer it was short; then the lines of `checks()`. Any finding makes the route answer 500 with the list, which Sentry records.

**Storefront**: availability from `stock()` through the cache. The store refreshes it after a `mark_paid` that answered `paid`, a `rebuild_paid` and an `add_units`; holds and releases leave unsold unchanged. A held item shows as available; Pay then says "someone is paying for this; back at HH:MM if they don't". Prices and content stay in Sanity.

**Stock move** (once, by the agent, after the schema exists): `add_units(product id, stock)` for every published Sanity product (no `drafts.` id), stock 0 included, so each has an offer. From then on nothing reads Sanity's stock field.

## 8. When something fails

| Failure | What happens | Why money and stock stay right |
|---|---|---|
| Buyer leaves mid-payment | the order waits, units held | freed only after Stripe confirms the cancel; a late payment still finds its units |
| Two Pays with the same key at once (a double click) | the IP lock runs them one after the other; the second gets the first's order | one order, one PaymentIntent |
| Server stops after the hold, before the PaymentIntent | the retry (same `idem_key`) carries on; else released later | no PaymentIntent, nothing to charge |
| Server stops after creating the PaymentIntent, before saving it | the retry gets the same one (key = order id); else released later | its client secret never left the server |
| Stripe doesn't answer | create: retry with the same key; cancel: units stay held | unknown ≠ failed |
| Event lost, repeated, early or out of order | a later Pay, release and housekeeping read Stripe too | every path re-reads Stripe; states only move forward; ledger rows unique |
| Database down or out of quota | Pay refuses before calling Stripe | no hold, no PaymentIntent, no charge |
| Payments land while the database or site is down | Stripe retries the events; housekeeping | synced on the next trigger |
| Turnstile down | Pay refuses | protects the quota |
| Database restored to an earlier point (Neon keeps 6 h [V]) | run housekeeping at once: it rebuilds paid orders from Stripe; until then their events answer 500 and Stripe retries | a unit resold in between shows as short; the owner refunds one buyer |
| `mark_paid` on an expired order | refused; the event answers 500 | can't happen: an order expires only after its payment can no longer happen |
| Units removed that are held or sold | refused | `CHECK (free >= 0)` |
| A price changes in Sanity mid-checkout | held orders keep their price; a Pay with the old total is refused | `expected_total` |

No backup copies: every paid order is whole on its Stripe PaymentIntent and every money movement is Stripe's record, so losing the database loses only the stock counts, which the owner recounts from the shelf.

## 9. Abuse

| Attack | Stopped by |
|---|---|
| Keep the database awake to burn its quota | a gate on every route that reaches it; the storefront reads the cached list; after paying, the browser asks Stripe, not us |
| Hold stock so others can't buy | Turnstile per hold; ≤ 5 units per order; ≤ 3 open holds per IP; holds end after 15 min and are released on demand |
| Test stolen cards through the form | a PaymentIntent needs a Turnstile-checked hold; 5 failed charges cancel it; 3DS |
| Fake a payment | only sync's read of Stripe marks an order paid |
| Pay less | Sanity prices and the session's quote; the total must equal the one shown; the server sets the amount |
| Forged or replayed Stripe events | signature; events only trigger a fresh read |
| Act on someone else's order | the order id lives only in the buyer's encrypted session cookie |
| Flood from one IP | rate-limit rule |

## 10. Limits that remain

- Many IPs plus paid bot-solving can still burn quotas. The gates keep them off the database, so money and stock stay right, but every request counts against Workers Paid's 10M a month, and past that Cloudflare bills, so a long flood costs money. $0 buys no headroom.
- Buyers sharing one public IP (mobile networks) share the 3-open-holds cap.
- An abandoned order keeps its personal data until it is released: by the next Pay for the same item or the next daily housekeeping.
- Without Stripe's webhook (local development without `stripe listen`), a paid order stays awaiting payment until a later Pay, a release or housekeeping reads Stripe; the buyer's page shows it paid at once.
- Until the owner page exists, stock changes are `add_units` calls the agent or the developer runs.
- Workers Logs (on in `wrangler.jsonc`) record route errors and housekeeping's findings.
- The cached stock list (§6, §7) needs a store a Worker can write at run time; the app's incremental cache is read-only static assets. Its home is chosen in the storefront step; until then Pay alone decides availability.
- Going live adds Stripe's per-sale fees and needs a host whose free plan allows selling (not checked).

## 11. Not in this build

BLIK (stays possible because the browser confirms; Stripe's server-side confirm excludes BLIK [V]) · owner page · emails · account order history on the new orders · invoices and VAT · shipped and tracking states · returns beyond a refund plus `add_units` · discounts · other currencies · Stripe fees in the ledger · live mode · carrying old-flow payments across the switch (test mode; sync ignores them).

## 12. Choices [C]

Hold 15 min · ≤ 5 units per order · ≤ 3 open holds per IP · 5 failed charges cancel · 3DS on every card · automatic capture (BLIK can't do manual capture [V]; stock is held before payment) · Turnstile fails closed · rate limit 20/min per IP on `/api/checkout/*` · housekeeping daily at 04:00 by the existing cron · Frankfurt region.

## 13. Code shape

Slice `features/checkout`, homes per `docs/organizational-pattern.md`:
- `adapters/neon/schema.sql`: the §4 tables, the §5 functions (SECURITY DEFINER, `search_path` fixed), and EXECUTE on them, and nothing else, for the role `checkout_app`, created if missing so the in-proof database has it too.
- `adapters/neon/store.ts`: `createStore(sql: Sql): Store`, one method per §5 function and read, named in camelCase (`reserve`, `attachPi`, …).
- `adapters/stripe/bank.ts`: the `Bank`. `adapters/turnstile/botCheck.ts`: the `BotCheck`, a `fetch` to Cloudflare's siteverify (the browser loads Cloudflare's script, so no package). `adapters/sanity/`: the `Catalog` (today's price reader).
- `core/ports.ts`: the ports below, added beside today's. `core/types/order.ts`: the data types below.
- `commands/`: `pay.ts`, `releaseOrder.ts`, `syncOrder.ts`, `handleStripeEvent.ts`, `runHousekeeping.ts`. Each takes its ports first (organizational pattern §2), then its input.
- `server.ts` wires the real adapters; its store refreshes the cached stock list after a `mark_paid` that answered `paid`, a `rebuild_paid` and an `add_units`. Routes in `app/` only call `server.ts`.
- The address step gains an email field, stored in the session's `email`, which nothing fills today.
- One new package, `@neondatabase/serverless`. It joins the vendor list of `docs/organizational-pattern.md` and the import gate, with the owner's approval.
- The build deletes what this replaces: the Sanity order write after payment, stock reads from Sanity and the Studio's stock field, the old payment commands and return handling, the old checkout proofs and `proof-book.md`.

PaymentIntent metadata, enough to rebuild the order: `order_id` (uuid), `lines` (`offer:qty:unit` joined by `,`; at most 5 lines, well under Stripe's 500-character limit), `ship` (`method:grosz`), `ship_to` (the address as JSON). Name and phone go in Stripe's `shipping`, email in `receipt_email`.

```ts
// core/types/order.ts
import type { OrderAddress } from "@/features/order"
export type OrderState = "awaiting_payment" | "paid" | "expired"
export type PaymentStatus =
  | "requires_payment_method" | "requires_confirmation" | "requires_action"
  | "processing" | "requires_capture" | "canceled" | "succeeded"
export type Payment = {
  id: string
  status: PaymentStatus
  amount: number                                   // grosz
  currency: string                                 // "pln"
  clientSecret: string
  metadata: Record<string, string>
  shipping: { name: string; phone: string } | null // the address travels in metadata ship_to
  receiptEmail: string | null
  charge: { id: string; amount: number } | null    // the succeeded charge
  failedCharges: number
  created: number                                  // epoch seconds
}
export type MoneyMove = { paymentId: string; kind: "refund" | "refund_failed" | "dispute"; amount: number; stripeId: string; at: number }   // at: epoch seconds
export type ReserveRefusal = "key_reused" | "paid_already" | "too_many_holds" | "too_many_units" | "unknown_offer" | "sold" | "held" | "total_changed"
export type PayInput = {
  idemKey: string; botToken: string; ipHash: string
  lines: { offerId: string; qty: number }[]
  email: string; name: string; phone: string; shipTo: OrderAddress
  ship: { method: string; grosz: number }
  expectedTotal: number
  sessionOrderId: string | null
}
export type PayResult =
  | { ok: true; orderId: string; total: number; clientSecret: string; holdUntil: number }   // holdUntil and heldUntil: epoch ms
  | { ok: false; reason: "bot" | "no_price" | "processing" | "bank_unavailable" | ReserveRefusal; total?: number; heldUntil?: number }

// core/ports.ts
export type Sql = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
export type Store = Record<string, unknown>   // one method per §5 function and read; the build types them
export type Bank = {
  createPayment(p: { amount: number; metadata: Record<string, string>; shipping: { name: string; phone: string; address: PayInput["shipTo"] }; receiptEmail: string; idempotencyKey: string }): Promise<Payment>
  readPayment(id: string): Promise<Payment>
  cancelPayment(id: string, idempotencyKey: string): Promise<Payment>
  moneyMoves(paymentId: string): Promise<MoneyMove[]>
  succeededSince(epochSeconds: number): Promise<Payment[]>
  moneyMovesSince(epochSeconds: number): Promise<MoneyMove[]>
  readEvent(rawBody: string, signature: string): { type: string; paymentId: string }
}
// Bank methods throw an error whose kind is "unavailable" (no answer, outcome unknown) or "refused" (Stripe said no); readEvent checks the signature locally, so it is never "unavailable".
// Commands read kind, never instanceof, so the proofs' stand-in bank needs no runtime import.
export type BotCheck = { verify(token: string): Promise<boolean> }
export type Catalog = { prices(ids: string[]): Promise<{ id: string; title: string; unitGrosz: number | null }[]> }
export type Clock = { now(): number }               // epoch ms
export type Ports = { store: Store; bank: Bank; catalog: Catalog; clock: Clock }

// commands: ports first, then input (docs/organizational-pattern.md §2)
pay(ports: Ports & { botCheck: BotCheck }, input: PayInput): Promise<PayResult>
releaseOrder(ports: Ports, orderId: string): Promise<"expired" | "paid" | "held">
syncOrder(ports: Ports, paymentId: string): Promise<void>
handleStripeEvent(ports: Ports, rawBody: string, signature: string): Promise<200 | 400 | 500>
runHousekeeping(ports: Ports & { cronSecret: string }, authorization: string | null): Promise<{ status: 200 | 401 | 500; findings: string[] }>
```
