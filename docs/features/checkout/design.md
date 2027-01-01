[Back: Checkout](README.md)
# Checkout system — design

Status: redesigned on 2026-12-24 at the owner's word: orders, stock and the ledger live in the app's existing Turso database, not a new Neon one (§3 says why). It changes only on the owner's word.
Scope: a buyer's basket becomes a paid order the owner can ship. Boutique audio shop, PLN, card, Stripe test mode, $0 extra running cost. This replaces how checkout stores orders, holds stock and takes payment. Kept as they are: the address step (it gains an email field and checks its fields, §13), the shipping step (choosing a rate fetches the rates again and binds the quote to the goods, §7), the signed session cookie, the AlleKurier shipping quote, product content and prices in Sanity. Out, each a later step: page looks, emails, account order history, an owner page.
Proofs: [proofs.md](proofs.md).

Marks: [V] checked in the provider's docs or by a test run · [C] a choice the owner may change · unmarked = follows from logic or arithmetic.

## 1. Requirements

Forced by logic:
1. Never sell more units than exist.
2. Every successful charge has an order holding everything needed to ship it: items, amounts, name, address, phone, email, shipping method.
3. At most one successful charge per order.
4. The buyer pays exactly the total the server computed from its own prices, and that is the total the buyer was shown.
5. An order is paid only when the server reads a succeeded PaymentIntent from Stripe. Anything from the browser can be forged.
6. An unknown payment outcome is never treated as failed. Units stay held until the payment can no longer happen; otherwise a late payment buys a unit already sold to someone else.
7. Card data reaches only Stripe.
8. $0 extra running cost.
9. No anonymous request reaches the database without passing a gate. A hold is a write anyone can ask for: if holds cost nothing, bots hold every unit and nobody can buy.

The owner's choices: Stripe PaymentIntent created by the server and paid in Stripe's embedded Payment Element (no hosted page); card first.

| # | Met by |
|---|---|
| 1 | Units leave `free` only with an order line, and `CHECK (free >= 0)` refuses any statement that would oversell. Units return only when the payment can no longer happen: Stripe confirmed the cancel, or no PaymentIntent was ever handed out. |
| 2 | The order is saved before its PaymentIntent exists. The PaymentIntent carries the whole order, so housekeeping rebuilds a lost order from Stripe. |
| 3 | One PaymentIntent per order (unique column); a PaymentIntent succeeds at most once. |
| 4 | The browser sends only the total it showed. The server reads prices from Sanity and the shipping quote from the signed session, refuses a mismatch and sets the PaymentIntent amount. The database refuses a charge row other than the order's total. |
| 5 | Only `sync`, which reads Stripe, marks an order paid. A Stripe event only makes it read; a browser saying "paid" only empties its own session. |
| 6 | `release` and a basket change cancel at Stripe first; only a confirmed cancel frees units; no answer keeps them held. |
| 7 | Stripe's Payment Element iframe; no request or table of ours has a card field. |
| 8 | Services the app already has, on the plans it already has (§2). |
| 9 | Pay needs a bot check, Stripe's events a signature, housekeeping a secret, each checked before the database (§6). The storefront never reads the database: it shows the stock count the checkout writes into Sanity (§7). |

## 2. Scale

Ceilings:
- Turso Free, the database the accounts already use: 500M rows read and 10M rows written a month, 5 GB, 1 day of point-in-time restore. It bills no compute time, so traffic can't put it to sleep or use up a month early. [V: pricing pages, 2026-12-24]
  - A checkout writes about 10 rows (order, lines, stock counts, ledger): ~1M checkouts a month.
  - Every query a Pay runs reads through an index: a hold reads its offers and order; a refused hold also reads the past lines of the offers it missed, which grow with their sales.
- Cloudflare Workers Paid (already paid): 10M requests a month included. A checkout makes about 5 requests, so storefront traffic reaches this first.
- Turnstile Free: unlimited challenges, up to 20 widgets.
- Stripe test mode: nothing is charged.

| Per checkout | Database | Stripe | Sanity |
|---|---|---|---|
| Storefront | none | none | as today |
| Pay | 2–4 calls | 1 create; +1 cancel when the basket changed | 1 read |
| After paying | none | 1 read, by the browser | none |
| Each Stripe event | 1–3 calls | 1–2 reads | 1 write after a sale |

A drop, e.g. 1,000 buyers in one minute for 10 units: at most 10 holds succeed and at most 10 PaymentIntents are created, whatever the arrival rate. The database runs one write at a time, and a hold that misses writes nothing.

Verdict: one Next.js app on Cloudflare Workers and the Turso database it already has. Neither speed nor quota limits this shop.

## 3. Parts

| Part | Needed because | Cost |
|---|---|---|
| Next.js app on Cloudflare Workers (OpenNext) | pages, the checkout API, the daily cron | $0 extra |
| Turso (libSQL), the app's database | one atomic write holds stock, order and total together | $0 |
| Stripe | takes the card, moves the money | $0 in test mode |
| Cloudflare Turnstile | a bot check before the only anonymous write | $0 [V] |

Kept from today: Sanity (product content, prices, titles, and the stock count the storefront shows), AlleKurier (the shipping quote), the iron-session cookie (checkout state), the Worker's cron trigger (`0 4 * * *` in `wrangler.jsonc`, calls `/api/checkout/sweep`), Sentry and Workers Logs (route errors).

Why Turso and not a new database: the accounts already live in it, with its client (`@libsql/client/web`) and its secrets (`DATABASE_URL`, `TURSO_AUTH_TOKEN`) in place. A second database would add a vendor, a login, a secret and a package that no requirement needs.

Each store call is one statement or one batch, and a batch is one transaction: if any statement breaks a rule, none of it is written [V: test run, 2026-12-24]. So no connection or lock is held across the network.

Not used, because no requirement needs them: a second database, queue, cache server, rate limiter, email service, backup copies (§8).

The agent sets up once: `schema.sql` run on the Turso database; a Turnstile widget (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`; local development uses Cloudflare's always-pass test keys); random `CHECKOUT_SECRET` and `CRON_SECRET`; the 6 event types on Stripe's webhook endpoint (§7); the stock move (§7).

## 4. Data

All money is integer grosz, PLN only. All times are integer epoch ms. `ship_to` is the address as JSON text. `offers.free` also checks `typeof(free) = 'integer'`: SQLite would keep 1.5 in an integer column, and a basket quantity comes from the browser, so a fractional quantity, `addUnits` or statement would leave fractional stock. This one rule is enough: prices are checked as whole numbers before `reserve`, and a rebuilt charge must equal its total.

```sql
offers (
  id       text primary key,                        -- Sanity product id
  free     integer not null check (free >= 0),      -- units anyone can hold now
  received integer not null                         -- units the owner added (net), plus units a rebuilt order took that weren't free
)

orders (
  id           text primary key,                    -- a uuid the store makes, or Stripe's metadata order_id when rebuilt
  idem_key     text,                                -- the Pay request's key; null on rebuilt orders
  request_hash text,                                -- hash of the lines, contact, address, shipping and shown total; null on rebuilt orders
  state        text not null check (state in ('awaiting_payment', 'paid', 'expired')),
  hold_until   integer not null,
  ip_hash      text,                                -- only while awaiting_payment
  email text, name text, phone text, ship_to text,  -- erased at expiry
  ship_method  text not null,
  items_grosz  integer not null check (items_grosz > 0),
  ship_grosz   integer not null check (ship_grosz >= 0),
  total_grosz  integer not null check (total_grosz = items_grosz + ship_grosz),
  stripe_pi    text unique,
  created_at   integer not null, paid_at integer, expired_at integer,
  check (state = 'expired' or (email, name, phone and ship_to all not null))
)

order_lines (
  order_id   text not null references orders,
  offer_id   text not null references offers,
  title      text not null,
  unit_grosz integer not null check (unit_grosz > 0),
  qty        integer not null check (qty between 1 and 5),
  primary key (order_id, offer_id)
)

money (                                              -- one row per money movement at Stripe
  id           integer primary key,
  order_id     text not null references orders,
  kind         text not null check (kind in ('charge', 'refund', 'refund_failed', 'dispute')),
  amount_grosz integer not null,                     -- + in, - out
  stripe_id    text not null,                        -- charge, refund or dispute balance-transaction id
  at           integer not null,
  unique (stripe_id, kind)
)

shipments (                                          -- shipments.sql: the parcel sent for an order; no row: not sent
  order_id text primary key references orders,
  tracking text not null check (tracking <> ''),
  at       integer not null,
  emailed  integer not null default 0 check (emailed in (0, 1))   -- the email service took the buyer's email with this number
)
```

Indexes: `unique (idem_key) where state <> 'expired'` (one live order per key; an expired order frees its key) · `(ip_hash) where ip_hash is not null` (the hold cap reads only open holds) · `order_lines (offer_id)` · money (order_id).

Per offer: received = free + held (lines of awaiting_payment orders) + sold (lines of paid orders).

The schema keeps every rule, by triggers, so a rule holds for any statement, including one the store never sends:

| Rule | Kept by a trigger on |
|---|---|
| A line takes its units from `free` when it is written; a line for an unknown offer is refused | insert into order_lines |
| An order's units return to `free` exactly when it moves from awaiting_payment to expired | update of orders.state |
| A state only moves forward: out of awaiting_payment, never back, never out of paid or expired | update of orders.state |
| An order's amounts and its PaymentIntent never change once set | update of orders |
| At most 3 open holds (awaiting_payment, hold not ended) per IP hash [C] | insert into orders |
| Every money row needs its order; a charge row needs that order paid and equal to its total | insert into money |
| Only a paid order gets a parcel, and never once all its money went back | insert into shipments |
| Ledger rows and order lines are never changed or deleted; orders are never deleted | update, delete |

No rule relies on foreign keys being switched on.

## 5. The store: the only code that writes

`createStore(db)` makes each operation one statement or one atomic batch. When a batch breaks a rule, nothing of it is written, and the store learns why by reading, in the batch's own order, so it never parses an error message. The caller passes every time in (`now`, `at`), so the same calls give the same result.

| Method | Does | Safe to repeat because |
|---|---|---|
| `reserve(r)` | hold + order, all or nothing (below) | `idemKey` |
| `attachPi(orderId, pi) → boolean` | saves the PaymentIntent id, only while awaiting_payment; false if another id is already there | sets only if empty or equal |
| `markPaid(orderId, chargeId, amount, at) → 'paid' \| 'already'` | awaiting_payment → paid, drops `ip_hash`, writes the charge row; throws on an expired or unknown order, or an amount other than the total | conditional move; unique row |
| `markExpired(orderId, at, pi) → boolean` | awaiting_payment → expired (its units return), only while its PaymentIntent is still `pi` (null: none), so one saved meanwhile is never cut off; erases email, name, phone, ship_to, ip_hash | conditional move |
| `recordMoney(orderId, kind, amount, stripeId, at) → boolean` | one ledger row; false if it was already there | unique `(stripe_id, kind)` |
| `rebuildPaid(r) → { short }` | a paid order from Stripe's copy (below) | the order id and `stripe_pi` are unique: a repeat throws and changes nothing |
| `addUnits(offerId, n) → free` | creates the offer if new; `free += n`, `received += n`; n may be negative | the CHECK refuses removing held or sold units |
| `setShelf(offerId, seen, count) → 'set' \| 'changed' \| 'reserved'` | the owner counted `count` units: `free` and `received` move by `count − seen`; `changed` when the shelf (free + held + sold and unsent) no longer holds `seen`, `reserved` when `count` is below the held and unsent units | a repeat finds the shelf no longer at `seen` |
| `markSent(orderId, tracking, at) → boolean` | the order's parcel; false when it was sent already or all its money went back | one parcel per order |
| `markEmailed(orderId, tracking)` | notes on the parcel that its buyer was emailed this number | only the parcel with this number; a repeat changes nothing |
| `undoSent(orderId) → boolean` | removes the parcel; false if there was none | nothing left to remove |

Reads: `stock()` (per offer: unsold = free + held), `orderView(orderId)` and `orderByPi(pi)` (id, state, idemKey, stripePi, totalGrosz, holdUntil and lines, or null), `endedHolds(now)` (awaiting_payment orders whose hold ended, oldest first), `paidOrders(since)` (paid orders paid or sent since then, still to send, or unsent with money that moved since then, newest first, each with what shipping needs, what was refunded and disputed, and its parcel, for the owner page), `ordersById(ids)` (the same shape), `buyers()` (id, name and email of every paid order), `orderSummariesByPi(ids)` (state and total), `shelf()` (per offer: free, and reserved = held + sold and unsent), `checks()` (one line per broken rule: `charge <order id>` when a paid order lacks exactly one charge row equal to its total; `stock <offer id>` when received ≠ free + held + sold).

`reserve` takes `{ idemKey, requestHash, ipHash, lines: [{ offerId, qty, title, unitGrosz }], email, name, phone, shipTo, shipMethod, shipGrosz, expectedTotal, replaces, now }` and returns `{ ok: true, orderId, total, holdUntil }` or `{ ok: false, reason, total?, heldUntil?, ended? }`. Reasons: `key_reused`, `paid_already`, `too_many_units`, `total_changed`, `too_many_holds`, `unknown_offer`, `sold`, `held`.
1. A live order (not expired) with this `idemKey`: same `requestHash` → awaiting_payment: return it as ok; paid: `paid_already`. Different hash → `key_reused`.
2. More than 5 units in all [C] → `too_many_units`.
3. total = Σ unit × qty + shipGrosz. Differs from `expectedTotal` → `total_changed` with the new total.
4. One batch: expire `replaces` (`{ orderId, pi }`) if given, while its PaymentIntent is still `pi` (already canceled at Stripe, or null: it never had one), so its units pass to the new order with no gap; insert the order, `hold_until` = now + 15 min [C]; insert its lines.
5. The batch broke a rule, so nothing was written. Read why, in the batch's order: a live order with this key now exists (a twin request won) → step 1; 3 open holds on this IP hash besides `replaces` → `too_many_holds`; then, judging every line: an offer that doesn't exist → `unknown_offer`; else a line whose free + held < qty (releasing every hold wouldn't be enough) → `sold`; else `held`, with `heldUntil` (when the last live hold on a missing line ends) and `ended` (the awaiting orders on missing lines whose hold ended). None of these → rethrow the batch's error.

`rebuildPaid` takes `{ orderId, stripePi, chargeId, amount, lines, email, name, phone, shipTo, shipMethod, shipGrosz, created, now }` and returns `{ short: [{ offerId, units }] }`. One batch: each line's offer is created if missing (nothing free) and given the units it lacks, added to `free` and `received` (those units are its `short`); then the order is inserted as paid, with no `idemKey`, `requestHash` or `ipHash`, `created_at` and `hold_until` = created, `paid_at` = now; then its lines and its charge row. The schema refuses an amount other than items + shipping.

## 6. Routes and gates

| Route | Gate, needs no database | Then |
|---|---|---|
| `POST /api/checkout/orders` | Turnstile token, verified with Cloudflare; fails closed [C] | pay (§7) |
| `POST /api/webhooks/stripe` (today's path) | Stripe signature | sync |
| `GET /api/checkout/sweep` (today's path, the Worker's daily cron) | `CRON_SECRET` bearer; an unset secret refuses every call | housekeeping |

No other route reaches the database: the storefront reads Sanity, and after paying the page learns the outcome from Stripe and the server writes only the session (§7). `CHECKOUT_SECRET` keys the IP hashes (HMAC-SHA-256 of the whole IPv4 address, or of the IPv6 /64, since one IPv6 user can rotate through a /64), so the database never holds an IP.

The Pay route takes the JSON body `{ idemKey, botToken, expectedTotal }` and answers `{ ok: true, total, clientSecret, holdUntil }` or a refusal `{ ok: false, reason, total?, heldUntil?, paymentId? }` with status 200; `{ ok: false, reason: "bad_request" }` with 400; `{ ok: false, reason: "error" }` with 500. It checks, before any of the above: a uuid `idemKey`, a token, a positive whole `expectedTotal`; a session with a basket of whole quantities of at least 1, an address whose fields are non-empty and within their caps, an email, and a shipping quote whose `shippingFor` is the basket it was quoted for (`productId:quantity` joined by `,`, sorted). Else 400.

## 7. Flows

**Pay**
1. Browser: the payment step shows the items (Sanity prices), the shipping quote and the total; the card is typed into the Payment Element, which has no PaymentIntent yet. On Pay: `elements.submit()`, then `POST /api/checkout/orders` with a fresh Turnstile token, the total shown and an `idemKey` kept in the tab: reused on retry, new whenever the basket or total changes. Basket, email, name (first and last), phone, address and shipping quote come from the signed session.
2. Server: Turnstile fails → `bot`; nothing else runs.
3. The session holds a paid order (its receipt not yet seen) → `paid_already` with its `paymentId`; the page shows that receipt, and a new purchase starts after it. The session holds an open order with another `idemKey` (the buyer changed something): cancel its PaymentIntent as `release` does (none → nothing to cancel), but leave the expiring to `reserve`. Canceled → `reserve` expires that order and hands its units on in the same batch (`replaces`: its id and PaymentIntent). Succeeded → sync it, `paid_already`. Processing → `processing`. Anything else, or no answer → `bank_unavailable`. Those three end the Pay with no new order.
4. Read prices and titles from Sanity; a product missing or without a valid price → `no_price`. `requestHash` = SHA-256 of the lines (sorted by offer id), email, name, phone, address, shipping and shown total. `reserve`. Refused `held` with ended holds → `release` each (one that throws is skipped), then `reserve` once more; that answer stands.
5. Order without a PaymentIntent → create one: idempotency key = order id; amount = total; PLN; card; 3DS requested [C]; metadata as in §13; shipping; receipt_email. A create that fails → expire the order at once (no payment was saved, so nothing can be paid) → `bank_unavailable`; a retry makes a new order with a new key, so Stripe's cached answer to the failed key never blocks it. Then `attachPi`; false means a release expired the order meanwhile → `bank_unavailable`. Order with one → read it: succeeded → sync, `paid_already` with its `paymentId`; canceled → `release`, `bank_unavailable` (the retry makes a new order); otherwise its client secret. No answer → `bank_unavailable`.
6. Save the order id in the session; return total, client secret and `holdUntil`.
7. Browser: `stripe.confirmPayment` (redirects only when the bank needs it), then shows the outcome Stripe gives it (after a redirect, `retrievePaymentIntent`). Succeeded → the server empties the basket and forgets the order: a session write that reaches neither the database nor Stripe. The order becomes paid through sync: its event, or later a Pay, a release or housekeeping.

**sync(payment)**: read the PaymentIntent. One without `order_id` in its metadata is not ours (made in the dashboard or by the old flow): ignore it. Otherwise find the order by PaymentIntent id or by that `order_id`; none → error (housekeeping rebuilds it).
- succeeded → `markPaid` (the currency must be PLN; the store checks amount and state); then every refund and dispute money movement → `recordMoney`.
- canceled → `markExpired` with that PaymentIntent.
- otherwise nothing.

**release(order)**
- Paid or expired already → that state.
- No PaymentIntent → `markExpired` with none. Safe: a PaymentIntent not yet saved never had its client secret sent, so nobody can pay it. False means a retried Pay saved one meanwhile: release again, now with it.
- Otherwise cancel it at Stripe (idempotency key `cancel-<order id>`). Canceled → `markExpired` with it. On any error, read it: succeeded → sync; canceled → `markExpired`; anything else (processing, no answer) → units stay held until the next try.
- Runs when a Pay is refused by ended holds, and in housekeeping. No timer frees units.

Stripe cancels a PaymentIntent in requires_payment_method, requires_confirmation, requires_action, requires_capture and rarely processing; after that "no additional charges are made by the PaymentIntent and any operations on the PaymentIntent fail with an error" [V]. That is what makes `release` safe.

**Stripe events**: 6 types: payment_intent.succeeded, payment_intent.canceled, charge.refunded, charge.refund.updated, charge.dispute.funds_withdrawn, charge.dispute.funds_reinstated. Stripe's webhook endpoint subscribes to exactly these. Check the signature, sync that PaymentIntent, answer 200; another type answers 200 and does nothing; an error answers 500 so Stripe retries. The event only triggers a fresh read, so lost, repeated, reordered or early events do no harm.

**Housekeeping** (daily by the Worker's cron; run it at once after a database restore):
1. `release` every order in `endedHolds(now)`; one that throws → `failed <order id>`, and the rest still run.
2. Stripe's succeeded PaymentIntents of the last 30 days that carry an `order_id`: no such order → `rebuildPaid`, titles from Sanity (a product no longer there gets its id as title); an order not yet paid → sync (its event was lost). Every PaymentIntent with a refund or dispute movement in the last 30 days → sync (sync is idempotent).
3. `checks()`.

Findings, in the order they happen: per rebuilt order, `rebuilt <order id>`, then `short <offer id> <units>` per offer it was short; `failed <payment id>` for a payment whose sync or rebuild threw (the rest still run); then the lines of `checks()`. Any finding makes the route answer 500 with the list, which Sentry and Workers Logs record.

**Storefront stock**: after a `markPaid` that answered `paid`, a `rebuildPaid` and an `addUnits`, `server.ts` writes each touched offer's unsold count into its Sanity product (`stock` = unsold, `reservedStock` = 0), and the daily sweep rewrites every count that differs. The storefront reads Sanity as today. Holds and releases leave unsold unchanged, so a held item shows as available; Pay then says "someone is paying for this; back at HH:MM if they don't". A failed write only delays the count: Pay alone decides what sells.

**Stock move** (once, by the agent, after the schema exists): `addUnits(product id, stock)` for every published Sanity product (no `drafts.` id), stock 0 included, so each has an offer. From then on only the checkout writes Sanity's stock field, and the Studio shows it read-only.

## 8. When something fails

| Failure | What happens | Why money and stock stay right |
|---|---|---|
| Buyer leaves mid-payment | the order waits, units held | freed only after Stripe confirms the cancel; a late payment still finds its units |
| A release and a retried Pay at once | the expiry applies only while the order still has the PaymentIntent the release saw; one saved meanwhile is canceled first | a client secret that was handed out is never cut off from its units |
| Two Pays with the same key at once (a double click) | the database writes one at a time; the second finds the first's order | one order, one PaymentIntent |
| Server stops after the hold, before the PaymentIntent | the retry (same `idemKey`) carries on; else released later | no PaymentIntent, nothing to charge |
| Server stops after creating the PaymentIntent, before saving it | the retry gets the same one (key = order id); else released later | its client secret never left the server |
| Stripe doesn't answer | create: the order expires at once and the retry makes a new one; read or cancel: units stay held | a payment never saved cannot be paid; unknown ≠ failed |
| Event lost, repeated, early or out of order | a later Pay, release and housekeeping read Stripe too | every path re-reads Stripe; states only move forward; ledger rows unique |
| Database down | Pay refuses before calling Stripe | no hold, no PaymentIntent, no charge |
| Payments land while the database or site is down | Stripe retries the events; housekeeping | synced on the next trigger |
| Turnstile down | Pay refuses | holds keep their cost |
| Sanity down | Pay refuses (`no_price`); stock counts wait for the next write or sweep | prices come only from Sanity; counts are display only |
| Database restored to an earlier point (Turso keeps 1 day) | run housekeeping at once: it rebuilds the paid orders of the last 30 days from Stripe; until then their events answer 500 and Stripe retries | a unit resold in between shows as short; the owner refunds one buyer |
| `markPaid` on an expired order | refused; the event answers 500 | can't happen: an order expires only after its payment can no longer happen |
| Units removed that are held or sold | refused | `CHECK (free >= 0)` |
| A price changes in Sanity mid-checkout | held orders keep their price; a Pay with the old total is refused | `expectedTotal` |

No backup copies: every paid order is whole on its Stripe PaymentIntent and every money movement is Stripe's record. Losing the database loses the stock counts, which the owner recounts from the shelf; housekeeping rebuilds the orders paid in the last 30 days, and older ones stay readable in Stripe's dashboard.

## 9. Abuse

| Attack | Stopped by |
|---|---|
| Hold stock so others can't buy | Turnstile per hold; ≤ 5 units per order; ≤ 3 open holds per IP (an IPv6 /64 counts as one); holds end after 15 min and are released on demand |
| Test stolen cards through the form | limited, not stopped: a PaymentIntent needs a Turnstile-checked hold; 3DS on every card; Stripe's Radar. One hold still lets a script try cards until 3DS or Radar stops it |
| Fake a payment | only sync's read of Stripe marks an order paid |
| Pay less | Sanity prices and the session's quote; the total must equal the one shown; the server sets the amount; the database refuses a charge row other than the total |
| Forged or replayed Stripe events | signature; events only trigger a fresh read |
| Act on someone else's order | the order id lives only in the buyer's encrypted session cookie |
| Run housekeeping at will | `CRON_SECRET`; an unset secret refuses every call |
| Flood | Cloudflare's own DDoS protection; every request that reaches the database passed a gate |

## 10. Limits that remain

- Many IPs plus paid bot-solving can still hold stock 15 minutes at a time, and every request counts against Workers Paid's 10M a month; past that Cloudflare bills, so a long flood costs money.
- Buyers sharing one public IP (mobile networks) share the 3-open-holds cap.
- An abandoned order keeps its personal data until it is released: by the next Pay for the same item or the next daily housekeeping.
- Without Stripe's webhook (local development without `stripe listen`), a paid order stays awaiting payment until a later Pay, a release or housekeeping reads Stripe; the buyer's page shows it paid at once.
- The storefront's count lags a sale by Sanity's cache (up to 5 minutes); Pay is never wrong.
- The owner page (`/manager`, owner only) lists paid orders of the last 30 days, payments of that time without an order, and adds units; shipping states, refunds and emails are later steps.
- One Stripe account serves one database: a second environment on the same Stripe account would see this one's payments, and its housekeeping would rebuild them.
- Paid orders keep the buyer's details, which shipping needs; a retention period is the owner's decision.
- Stripe keeps the answer to an idempotency key for 24 hours, a failed cancel included: a release whose cancel failed reads the payment and tries again the next day.
- Going live adds Stripe's per-sale fees and needs a host whose plan allows selling (not checked).

## 11. Not in this build

BLIK (stays possible because the browser confirms; Stripe's server-side confirm excludes BLIK [V]) · emails but the parcel's · invoices and VAT · returns beyond a refund plus `addUnits` · discounts · other currencies · Stripe fees in the ledger · live mode · carrying old-flow payments across the switch (test mode; sync ignores them). The owner page, parcels and tracking came later: [admin](../admin/README.md).

## 12. Choices [C]

Hold 15 min · ≤ 5 units per order · ≤ 3 open holds per IP · 3DS on every card · automatic capture (BLIK can't do manual capture [V]; stock is held before payment) · Turnstile fails closed · housekeeping daily at 04:00 by the existing cron.

## 13. Code shape

Slice `features/checkout`, homes per `docs/organizational-pattern.md`:
- `adapters/turso/schema.sql`: the §4 tables, indexes and triggers, and nothing else.
- `adapters/turso/store.ts`: `createStore(db: Db): Store`, one method per §5 operation and read.
- `adapters/stripe/bank.ts`: the `Bank`. `adapters/turnstile/botCheck.ts`: the `BotCheck`, a `fetch` to Cloudflare's siteverify (the browser loads Cloudflare's script, so no package). `adapters/sanity/catalog.ts`: the `Catalog` (today's price reader).
- `core/ports.ts`: the ports below, added beside today's. `core/types/order.ts`: the data types below.
- `commands/`: `pay.ts`, `releaseOrder.ts`, `syncOrder.ts`, `handleStripeEvent.ts`, `runHousekeeping.ts`. Each takes its ports first (organizational pattern §2), then its input.
- `server.ts` wires the real adapters, with `@libsql/client/web` as the `Db`. Its store writes the stock counts after a `markPaid` that answered `paid`, a `rebuildPaid` and an `addUnits`, through the products slice, which owns every write to a product (`features/products/server.ts`). Routes in `app/` only call `server.ts`.
- The address step gains an email field, stored in the session's `email`, and refuses an address no courier can use, by the address slice's `readAddress`; Pay reads the address by the same rule. The shipping step's page only reads; choosing a rate fetches the rates again, saves the quote only if it is among them, with the carrier's own names, and records `shippingFor`.
- The owner page, in the admin slice through `features/checkout/server.ts`: paid orders of the last 30 days, payments without an order (the old Sanity orders or the store), and an add-units form.
- No new package.
- The old flow (Sanity order write after payment, the old payment commands and return handling, the old proof book) is deleted.

PaymentIntent metadata, enough to rebuild the order: `order_id` (uuid), `lines` (`offer:qty:unit` joined by `,`; at most 5 lines, well under Stripe's 500-character limit), `ship` (`method:grosz`), `ship_to` (the address as JSON). Name and phone go in Stripe's `shipping`, email in `receipt_email`.

```ts
// core/types/order.ts
export type ShipTo = { regionCode: string; postalCode: string; street: string; streetNumber: string; city: string }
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
  created: number                                  // epoch seconds
}
export type MoneyMove = { paymentId: string; kind: "refund" | "refund_failed" | "dispute"; amount: number; stripeId: string; at: number }   // at: epoch seconds
export type Line = { offerId: string; qty: number; title: string; unitGrosz: number }
export type OrderView = { id: string; state: OrderState; idemKey: string | null; stripePi: string | null; totalGrosz: number; holdUntil: number; lines: Line[] }
export type BuyerOrder = {   // as its buyer sees it
  id: string; paidAt: number; totalGrosz: number
  email: string; name: string; phone: string; shipTo: ShipTo; shipMethod: string; lines: Line[]
}
export type PaidOrder = BuyerOrder & {   // with what the owner works on
  paymentId: string | null; refundedGrosz: number; disputedGrosz: number
  sent: { tracking: string; at: number; emailed: boolean } | null
}
export type ReserveRefusal = "key_reused" | "paid_already" | "too_many_units" | "total_changed" | "too_many_holds" | "unknown_offer" | "sold" | "held"
export type ReserveInput = {
  idemKey: string; requestHash: string; ipHash: string
  lines: Line[]
  email: string; name: string; phone: string; shipTo: ShipTo
  shipMethod: string; shipGrosz: number
  expectedTotal: number
  replaces: { orderId: string; pi: string | null } | null
  now: number
}
export type ReserveResult =
  | { ok: true; orderId: string; total: number; holdUntil: number }
  | { ok: false; reason: ReserveRefusal; total?: number; heldUntil?: number; ended?: string[] }
export type RebuildInput = {
  orderId: string; stripePi: string; chargeId: string; amount: number
  lines: Line[]
  email: string; name: string; phone: string; shipTo: ShipTo
  shipMethod: string; shipGrosz: number
  created: number; now: number                     // epoch ms
}
export type PayInput = {
  idemKey: string; botToken: string; ipHash: string
  lines: { offerId: string; qty: number }[]
  email: string; name: string; phone: string; shipTo: ShipTo
  ship: { method: string; grosz: number }
  expectedTotal: number
  sessionOrderId: string | null
}
export type PayResult =
  | { ok: true; orderId: string; total: number; clientSecret: string; holdUntil: number }   // holdUntil and heldUntil: epoch ms
  | { ok: false; reason: "bot" | "no_price" | "processing" | "bank_unavailable" | ReserveRefusal; total?: number; heldUntil?: number; paymentId?: string }   // paymentId: with paid_already, the paid payment

// core/ports.ts
export type Statement = { sql: string; args: (string | number | null)[] }
export type Db = {   // the part of @libsql/client the store uses; rows are read by column name
  execute(s: Statement): Promise<{ rows: Record<string, unknown>[]; rowsAffected: number }>
  batch(s: Statement[], mode: "write"): Promise<{ rows: Record<string, unknown>[]; rowsAffected: number }[]>
}
export type Store = {
  reserve(r: ReserveInput): Promise<ReserveResult>
  attachPi(orderId: string, pi: string): Promise<boolean>
  markPaid(orderId: string, chargeId: string, amount: number, at: number): Promise<"paid" | "already">
  markExpired(orderId: string, at: number, pi: string | null): Promise<boolean>
  recordMoney(orderId: string, kind: MoneyMove["kind"], amount: number, stripeId: string, at: number): Promise<boolean>
  rebuildPaid(r: RebuildInput): Promise<{ short: { offerId: string; units: number }[] }>
  addUnits(offerId: string, n: number): Promise<number>
  stock(): Promise<{ offerId: string; unsold: number }[]>
  orderView(orderId: string): Promise<OrderView | null>
  orderByPi(pi: string): Promise<OrderView | null>
  endedHolds(now: number): Promise<string[]>
  paidOrders(since: number): Promise<PaidOrder[]>
  ordersById(ids: string[]): Promise<PaidOrder[]>
  buyers(): Promise<{ orderId: string; name: string; email: string }[]>
  markSent(orderId: string, tracking: string, at: number): Promise<boolean>
  markEmailed(orderId: string, tracking: string): Promise<void>
  undoSent(orderId: string): Promise<boolean>
  shelf(): Promise<{ offerId: string; free: number; reserved: number }[]>
  setShelf(offerId: string, seen: number, count: number): Promise<"set" | "changed" | "reserved">
  checks(): Promise<string[]>
}
export type Bank = {
  createPayment(p: { amount: number; metadata: Record<string, string>; shipping: { name: string; phone: string; address: ShipTo }; receiptEmail: string; idempotencyKey: string }): Promise<Payment>
  readPayment(id: string): Promise<Payment>
  cancelPayment(id: string, idempotencyKey: string): Promise<Payment>
  moneyMoves(paymentId: string): Promise<MoneyMove[]>
  succeededSince(epochSeconds: number): Promise<Payment[]>
  moneyMovesSince(epochSeconds: number): Promise<MoneyMove[]>
  readEvent(rawBody: string, signature: string): Promise<{ type: string; paymentId: string }>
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
