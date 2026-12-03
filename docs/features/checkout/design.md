[Back: Checkout](README.md)
# Checkout system — design

Status: locked by the owner on 2026-12-03. It changes only on the owner's word.
Scope: a buyer's basket becomes a paid order the owner can ship. Boutique audio shop, PLN, card, Stripe test mode, $0 running cost. This replaces how checkout stores orders, holds stock and takes payment. Kept as they are: the address and shipping steps with their signed session cookie, the AlleKurier shipping quote, product content and prices in Sanity. Out, each a later step: page looks, emails, account order history, an owner page.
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
9. No anonymous request may wake the database. Kept awake, the free database runs out of the month's compute on day 17 and checkout stops until the next month (§2).

The owner's choices: Stripe PaymentIntent created by the server and paid in Stripe's embedded Payment Element (no hosted page); Neon Postgres, separate from Sanity, holds orders, payments, the ledger and stock; card first; the agent moves today's stock out of Sanity once.

| # | Met by |
|---|---|
| 1 | A hold is `free = free - qty where free >= qty` with `CHECK (free >= 0)`. Units return only when the payment can no longer happen: Stripe confirmed the cancel, or no PaymentIntent was ever handed out. |
| 2 | The order is saved before its PaymentIntent exists. The PaymentIntent carries the whole order, so a lost order is rebuilt from Stripe. |
| 3 | One PaymentIntent per order (unique column); a PaymentIntent succeeds at most once. |
| 4 | The browser sends only the total it showed. The server reads prices from Sanity and the shipping quote from the signed session, computes the total in the hold's transaction, refuses a mismatch and sets the PaymentIntent amount. |
| 5 | Only `sync`, which reads Stripe, calls `mark_paid`. |
| 6 | `release` cancels at Stripe first; only a confirmed cancel frees units; no answer keeps them held. |
| 7 | Stripe's Payment Element iframe; no request or table of ours has a card field. |
| 8 | Free plans only (§2). |
| 9 | Every route that reaches the database first passes a check that needs no database (§6). |

## 2. Scale

Free-plan ceilings [V]:
- Neon Free: 100 CU-hours a month, at least 0.25 CU while awake, sleeps after 5 idle minutes; going over suspends the database until the next month.
  - Awake all month: 0.25 × 720 h = 180 CU-h, so the quota ends on day 17.
  - A lone checkout keeps it awake for its own few minutes plus 5 idle ones, ≈ 0.03 CU-h: about 3,000 a month, ~100 a day. Checkouts close together share one wake. The daily housekeeping adds one wake a day.
- Vercel Hobby: 1M function calls a month; going over pauses the project for up to 30 days. A checkout makes about 5 calls, so storefront traffic reaches this first.
- Turnstile Free: unlimited challenges, up to 20 widgets.
- Stripe test mode: nothing is charged.

| Per checkout | Database | Stripe | Sanity |
|---|---|---|---|
| Storefront | none; one read per stock change | none | as today |
| Pay | 1–2 function calls | 1 create | 1 read |
| Check | 1 read | ≤ 4 reads | none |
| Each Stripe event | 1 call | ≤ 4 reads | none |

A drop, e.g. 1,000 buyers in one minute for 10 units: at most 10 holds succeed and at most 10 PaymentIntents are created, whatever the arrival rate. Every other Pay runs one update that matches no row and holds no lock.

Verdict: one Next.js app on Vercel and one Neon Postgres. Speed never limits this shop; the free compute does, at ~100 lone checkouts a day, far above a boutique's order count.

## 3. Parts

| Part | Needed because | Cost |
|---|---|---|
| Next.js app on Vercel Hobby | pages, the checkout API, the daily cron | $0 [V] |
| Neon Postgres Free | one transaction holds stock, order and total together | $0 [V] |
| Stripe | takes the card, moves the money | $0 in test mode |
| Cloudflare Turnstile | a bot check before the only anonymous write | $0 [V] |
| Vercel firewall, one rate-limit rule | stops one-IP floods before functions run | $0 [V] |

Kept from today: Sanity (product content, prices, titles), AlleKurier (the shipping quote), the iron-session cookie (checkout state), Vercel Cron (already calls `/api/checkout/sweep` daily), Sentry (records route errors).

The app talks to Neon over Neon's HTTP driver. Each command is one SQL function call, which is one transaction, so there is no connection pool to exhaust. Neon and the functions run in the same region [C: Frankfurt].

Not used, because no requirement needs them: queue, cache server, second database, email service, backup copies (§8).

## 4. Data

All money is integer grosz, PLN only. The app's database user may only EXECUTE the functions in §5, so no row is written any other way and ledger rows are never changed or deleted.

```sql
offers (
  id       text primary key,                 -- Sanity product id
  free     int  not null check (free >= 0),  -- units anyone can hold now
  received int  not null                     -- units the owner has added, net
)

orders (
  id           uuid primary key default gen_random_uuid(),
  idem_key     uuid not null unique,
  request_hash text not null,                          -- hash of everything sent except the bot token
  state        text not null check (state in ('awaiting_payment', 'paid', 'expired')),
  hold_until   timestamptz not null,
  ip_hash      text,                                   -- only while awaiting_payment
  email text, name text, phone text, ship_to jsonb,    -- erased at expiry
  ship_method  text not null,
  items_grosz  int not null,
  ship_grosz   int not null,
  total_grosz  int not null check (total_grosz = items_grosz + ship_grosz),
  stripe_pi    text unique,
  created_at   timestamptz not null, paid_at timestamptz, expired_at timestamptz,
  check (state = 'expired' or (email, name, phone, ship_to) is not null)
)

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

The caller passes every time in (`now`, `at`), so the same calls give the same result.

| Function | Does | Safe to repeat because |
|---|---|---|
| `reserve(p jsonb) → jsonb` | hold + order, all or nothing (below) | `idem_key` |
| `attach_pi(order_id, pi) → boolean` | saves the PaymentIntent id, only while awaiting_payment; false if another id is already there | sets only if empty or equal |
| `mark_paid(order_id, charge_id, amount, at) → text` | awaiting_payment → paid, drops `ip_hash`, writes the charge row; returns `'paid'` or `'already'`; raises on an expired order or an amount other than the total | conditional move; unique row |
| `mark_expired(order_id, at) → boolean` | awaiting_payment → expired; units back to `free`; erases email, name, phone, ship_to, ip_hash | conditional move |
| `record_money(order_id, kind, amount, stripe_id, at) → boolean` | one ledger row; false if it was already there | unique `(stripe_id, kind)` |
| `rebuild_paid(p jsonb) → jsonb` | a paid order from Stripe's copy, taking its units as far as `free` allows; returns the units it was short per offer | unique `stripe_pi` |
| `add_units(offer_id, n) → int` | creates the offer if new; `free += n`, `received += n`; n may be negative; returns `free` | the CHECK refuses removing held or sold units; a sale at the same moment can't be lost |

Reads: `stock()` (per offer: unsold = free + held), `order_view(order_id)`, `order_by_pi(pi)`, `ended_holds(now)` (awaiting_payment whose hold ended), `checks()` (one text line per broken rule).

`reserve` takes `{ idem_key, request_hash, ip_hash, lines: [{ offer_id, qty, title, unit_grosz }], email, name, phone, ship_to, ship_method, ship_grosz, expected_total, replaces, now }` and returns `{ ok: true, order_id, total, hold_until }` or `{ ok: false, reason, total?, held_until?, ended? }`. Reasons: `key_reused`, `too_many_holds`, `too_many_units`, `unknown_offer`, `sold`, `held`, `total_changed`. One transaction:
1. Key seen before: same `request_hash` → return that order as ok; different → `key_reused`.
2. `replaces` given (its PaymentIntent already canceled at Stripe, or it never had one) → `mark_expired` it first, so its units pass to the new order with no gap.
3. Lock the IP hash; 3 open holds already [C] → `too_many_holds` (open = awaiting_payment and `hold_until` > now).
4. More than 5 units [C] → `too_many_units`. Lines in offer-id order (one lock order everywhere, so no deadlocks). Each: `update offers set free = free - qty where id = … and free >= qty`. A miss undoes everything and says why: `unknown_offer`; `sold` (not enough free units and none held); `held` with `held_until` (live holds) or `held` with `ended` (ids of orders whose hold ended).
5. total = Σ unit × qty + ship_grosz. Differs from `expected_total` → undo, `total_changed` with the new total.
6. Insert the order and its lines; `hold_until` = now + 15 min [C].

## 6. Routes and gates

| Route | Gate, needs no database | Then |
|---|---|---|
| `POST /api/checkout/orders` | Turnstile token, verified with Cloudflare; fails closed [C] | pay (§7) |
| `POST /api/checkout/check` | the order id inside the encrypted session cookie | read; sync if awaiting payment |
| `POST /api/webhooks/stripe` (today's path) | Stripe signature | sync |
| `GET /api/checkout/sweep` (today's path, Vercel Cron daily) | `CRON_SECRET` bearer | housekeeping |
| storefront stock | none | the cached `stock()` list: one list, no parameters, so nobody can force a miss; the database is read only after a refresh |

`CHECKOUT_SECRET` keys the IP hashes. Firewall rule [C]: per IP, 20 requests a minute to `/api/checkout/*`.

## 7. Flows

**Pay**
1. Browser: the payment step shows the items (Sanity prices), the shipping quote and the total; the card is typed into the Payment Element, which has no PaymentIntent yet. On Pay: `elements.submit()`, then `POST /api/checkout/orders` with a fresh Turnstile token, the total shown and an `idem_key` kept in the tab: reused on retry, new whenever the basket or total changes. Basket, email, name, phone, address and shipping quote come from the signed session.
2. Server: Turnstile fails → 403.
3. The session holds an open order for a different request (the buyer changed something): cancel its PaymentIntent at Stripe. Paid or still processing → stop and say so. `reserve` then expires it and hands its units on in one transaction.
4. Read prices and titles from Sanity; a product without a valid price → refuse. `reserve`. Blocked only by ended holds → `release` those, `reserve` once more.
5. Order without a PaymentIntent → create one: idempotency key = order id; amount = total; PLN; card; 3DS requested [C]; metadata as in §13; shipping; receipt_email. Then `attach_pi`. Order with one → read it for its client secret.
6. Save the order id in the session; return total, client secret and `hold_until`.
7. Browser: `stripe.confirmPayment` (redirects only when the bank needs it), then Check.

**Check**: the session's order: paid or expired → return it; awaiting with a PaymentIntent → sync first. "Expired" always means nothing was charged.

**sync(order)**: read the PaymentIntent with its charges, refunds and disputes; the order is found by PaymentIntent id or by the order id in its metadata.
- succeeded → `mark_paid` (amount, currency and order id must match); no order at all → `rebuild_paid`.
- canceled → `mark_expired`.
- 5 failed charges [C] → `release`.
- otherwise nothing.
- every refund and dispute money movement → `record_money`.

**release(order)**
- No PaymentIntent → `mark_expired`. Safe: a PaymentIntent not yet saved never had its client secret sent, so nobody can pay it.
- Otherwise cancel it at Stripe. Canceled → `mark_expired`. On any error, read it: succeeded → sync; canceled → `mark_expired`; processing or no answer → units stay held until the next try.
- Runs when a Pay is blocked by ended holds, after 5 failed charges, and in housekeeping. No timer frees units.

Stripe cancels a PaymentIntent in requires_payment_method, requires_confirmation, requires_action, requires_capture and rarely processing; after that "no additional charges are made by the PaymentIntent and any operations on the PaymentIntent fail with an error" [V]. That is what makes `release` safe.

**Stripe events**: 7 types: payment_intent.succeeded, .payment_failed, .canceled; charge.refunded, charge.refund.updated, charge.dispute.funds_withdrawn, .funds_reinstated. Check the signature, sync that PaymentIntent's order, answer 200; an error answers 500 so Stripe retries. The event only triggers a fresh read, so lost, repeated or reordered events do no harm.

**Housekeeping** (daily by Vercel Cron; run it at once after a database restore):
1. `release` every order in `ended_holds(now)`. This also finds payments whose events were lost.
2. Stripe lists of the last 30 days: succeeded PaymentIntents that carry an order id but have no paid order → sync; refunds and disputes missing from the ledger → sync their orders.
3. `checks()`: every paid order has one charge row equal to its total; per offer, received = free + held + sold.
Anything rebuilt, short or broken makes the route answer 500 with the list, which Sentry records.

**Storefront**: availability from `stock()` through the cache, refreshed after `mark_paid`, `rebuild_paid` and `add_units`. Holds and releases leave unsold unchanged, so they don't refresh it. A held item shows as available; Pay then says "someone is paying for this; back at HH:MM if they don't". Prices and content stay in Sanity.

**Stock move** (once, by the agent, after the schema exists): `add_units(product id, stock)` for every Sanity product with stock. From then on nothing reads Sanity's stock field.

## 8. When something fails

| Failure | What happens | Why money and stock stay right |
|---|---|---|
| Buyer leaves mid-payment | the order waits, units held | freed only after Stripe confirms the cancel; a late payment still finds its units |
| Server stops after the hold, before the PaymentIntent | the retry (same `idem_key`) carries on; else released later | no PaymentIntent, nothing to charge |
| Server stops after creating the PaymentIntent, before saving it | the retry gets the same one (key = order id); else released later | its client secret never left the server |
| Stripe doesn't answer | create: retry with the same key; cancel: units stay held | unknown ≠ failed |
| Event lost, repeated or out of order | Check, release and housekeeping read Stripe too | every path re-reads Stripe; states only move forward; ledger rows unique |
| Database down or out of quota | Pay refuses before calling Stripe | no hold, no PaymentIntent, no charge |
| Payments land while the database or site is down | Stripe retries the events; Check; housekeeping | synced on the next trigger |
| Turnstile down | Pay refuses | protects the quota |
| Database restored to an earlier point (Neon keeps 6 h [V]) | run housekeeping at once: it rebuilds paid orders from Stripe and takes their units | a unit resold in between shows as short; the owner refunds one buyer |
| `mark_paid` on an expired order | refused; the event answers 500 | can't happen: an order expires only after its payment can no longer happen |
| Units removed that are held or sold | refused | `CHECK (free >= 0)` |
| A price changes in Sanity mid-checkout | held orders keep their price; a Pay with the old total is refused | `expected_total` |

No backup copies: every paid order is whole on its Stripe PaymentIntent and every money movement is Stripe's record, so losing the database loses only the stock counts, which the owner recounts from the shelf.

## 9. Abuse

| Attack | Stopped by |
|---|---|
| Keep the database awake to burn its quota | gates on every route; the storefront reads the cached list |
| Hold stock so others can't buy | Turnstile per hold; ≤ 5 units per order; ≤ 3 open holds per IP; holds end after 15 min and are released on demand |
| Test stolen cards through the form | a PaymentIntent needs a Turnstile-checked hold; 5 failed charges cancel it; 3DS |
| Fake a payment | only sync's read of Stripe marks an order paid |
| Pay less | Sanity prices and the session's quote; the total must equal the one shown; the server sets the amount |
| Forged or replayed Stripe events | signature; events only trigger a fresh read |
| Act on someone else's order | the order id lives only in the buyer's encrypted session cookie |
| Flood from one IP | firewall rule |

## 10. Limits that remain

- Many IPs plus paid bot-solving can still use up the free quotas; e.g. 100 requests/s uses Vercel's 1M monthly calls in under 3 hours. Checkout then stops until the quota resets; money and stock stay right. $0 buys no headroom.
- Buyers sharing one public IP (mobile networks) share the 3-open-holds cap.
- An abandoned order keeps its personal data until it is released: by the next Pay for the same item or the next daily housekeeping.
- Until the owner page exists, stock changes are `add_units` calls the agent or the developer runs.
- Vercel Hobby keeps function logs for 1 hour [V]; Sentry keeps the errors.
- Going live adds Stripe's per-sale fees and needs a host whose free plan allows selling (not checked).

## 11. Not in this build

BLIK (stays possible because the browser confirms; Stripe's server-side confirm excludes BLIK [V]) · owner page · emails · account order history on the new orders · invoices and VAT · shipped and tracking states · returns beyond a refund plus `add_units` · discounts · other currencies · Stripe fees in the ledger · live mode.

## 12. Choices [C]

Hold 15 min · ≤ 5 units per order · ≤ 3 open holds per IP · 5 failed charges cancel · 3DS on every card · automatic capture (BLIK can't do manual capture [V]; stock is held before payment) · Turnstile fails closed · firewall 20/min per IP on `/api/checkout/*` · housekeeping daily at 04:00 by the existing cron · Frankfurt region.

## 13. Code shape

Slice `features/checkout`, homes per `docs/organizational-pattern.md`:
- `adapters/neon/schema.sql`: the §4 tables, the §5 functions, and a role that may only EXECUTE them.
- `adapters/neon/store.ts`: `createStore(sql: Sql): Store`, one method per §5 function.
- `adapters/stripe/bank.ts`: the `Bank`. `adapters/turnstile/botCheck.ts`: the `BotCheck`. `adapters/sanity/`: the `Catalog` (today's price reader).
- `core/ports.ts`: the ports below, added beside today's. `core/types/order.ts`: the data types below. `core/rules/bankError.ts`: `BankError`.
- `commands/`: `pay.ts`, `checkOrder.ts`, `releaseOrder.ts`, `syncOrder.ts`, `handleStripeEvent.ts`, `runHousekeeping.ts`. Each takes its ports first (organizational pattern §2), then its input.
- `server.ts` wires the real adapters and refreshes the cached stock list after commands that can mark paid, rebuild or add units. Routes in `app/` only call `server.ts`.

PaymentIntent metadata, enough to rebuild the order: `order_id` (uuid), `lines` (`offer:qty:unit` joined by `,`), `ship` (`method:grosz`), `ship_to` (the address as JSON). Name and phone go in Stripe's `shipping`, email in `receipt_email`.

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
  shipping: { name: string; phone: string; address: OrderAddress } | null
  receiptEmail: string | null
  charge: { id: string; amount: number } | null    // the succeeded charge
  failedCharges: number
  created: number                                  // epoch seconds
}
export type MoneyMove = { paymentId: string; kind: "refund" | "refund_failed" | "dispute"; amount: number; stripeId: string; at: number }   // at: epoch seconds
export type ReserveRefusal = "key_reused" | "too_many_holds" | "too_many_units" | "unknown_offer" | "sold" | "held" | "total_changed"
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
  | { ok: false; reason: "bot" | "no_price" | "paid_already" | "processing" | "bank_unavailable" | ReserveRefusal; total?: number; heldUntil?: number }

// core/ports.ts
export type Sql = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
export type Store = Record<string, unknown>   // one method per §5 function and read; the build sets them
export type Bank = {
  createPayment(p: { amount: number; metadata: Record<string, string>; shipping: Payment["shipping"]; receiptEmail: string; idempotencyKey: string }): Promise<Payment>
  readPayment(id: string): Promise<Payment>
  cancelPayment(id: string, idempotencyKey: string): Promise<Payment>
  moneyMoves(paymentId: string): Promise<MoneyMove[]>
  succeededSince(epochSeconds: number): Promise<Payment[]>
  moneyMovesSince(epochSeconds: number): Promise<MoneyMove[]>
  readEvent(rawBody: string, signature: string): { type: string; paymentId: string }
}
// Bank methods throw an error whose kind is "unavailable" (no answer, outcome unknown) or "refused" (Stripe said no).
// Commands read kind, never instanceof, so the proofs' stand-in bank needs no runtime import.
export type BotCheck = { verify(token: string): Promise<boolean> }
export type Catalog = { prices(ids: string[]): Promise<{ id: string; title: string; unitGrosz: number | null }[]> }
export type Clock = { now(): number }               // epoch ms

export type Ports = { store: Store; bank: Bank; catalog: Catalog; clock: Clock }

// commands: ports first, then input (docs/organizational-pattern.md §2)
pay(ports: Ports & { botCheck: BotCheck }, input: PayInput): Promise<PayResult>
checkOrder(ports: Ports, orderId: string): Promise<OrderState>
releaseOrder(ports: Ports, orderId: string): Promise<"expired" | "paid" | "held">
syncOrder(ports: Ports, paymentId: string): Promise<void>
handleStripeEvent(ports: Ports, rawBody: string, signature: string): Promise<200 | 400 | 500>
runHousekeeping(ports: Ports & { cronSecret: string }, authorization: string | null): Promise<{ status: 200 | 401 | 500; findings: string[] }>
```
