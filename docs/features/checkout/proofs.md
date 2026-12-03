[Back: Checkout](README.md)
# Checkout proofs

Scope: proves the locked design ([design.md](design.md)) on stock, money and gates, written before the build. Looks, wording, emails and the old flow are outside it.

Run: `npm run proof:checkout-sql`. It runs the 8 files below with `node:test`; exit 0 means every proof said yes.
Now (red): proof 0 passes, because it tests the stand-in bank and not the shop. Proofs 1–15 fail with "schema not built yet" or "not built yet" until the build lands.

## Why a yes can be trusted

- **Real database.** Postgres runs inside the proof (PGlite) with the real `features/checkout/adapters/neon/schema.sql`. Nothing stands in for the database.
- **Stand-ins only for outside systems**: the bank (Stripe), the bot check (Turnstile), the catalog (Sanity prices) and the clock. Proof 0 shows the bank stand-in keeps Stripe's rules before any shop proof is believed.
- **Expected values are written by hand** from the design. The shop is never asked what the right answer is.
- **Every refusal has a control**: the same call with one thing fixed succeeds, so the refusal can only come from its own reason.
- **Same run, same verdicts**: no network, no real time, no random outcome. Every test starts from a fresh database and fresh stand-ins.

## Shape (SOLID)

- One claim per test; one outside system per stand-in.
- Commands take only the ports they use; proofs pass stand-ins and the in-proof database, production passes the real adapters (`server.ts`).
- The stand-ins keep the real contracts, so they can replace the real adapters. Bank errors carry `kind` (`"unavailable"` or `"refused"`); commands read `kind`, never `instanceof`, so the stand-ins import no runtime code.
- A new case is a new row or call in a test, never a change to a helper.

## Files

- `tests/checkout/postgres.mjs`: `startDatabase()` returns `{ sql, statements }`. `sql(text, params)` runs on an in-memory PGlite that has run `schema.sql` and returns rows. `statements()` counts the statements run through `sql` so far. A missing schema throws `schema not built yet: features/checkout/adapters/neon/schema.sql`.
- `tests/checkout/stand-ins.mjs`: `bank()`, `botCheck()`, `catalog()`, `clock()`, each recording its calls in `calls`. The bank also has the buyer's and Stripe's side: `succeed(id)`, `fail(id)` (one failed charge), `process(id)`, `dark()` and `light()` (every call throws `unavailable` while dark), `addMove(move)`, `seed(payment)`, `event(type, paymentId)` (a signed body), `onCreate` (a hook run inside `createPayment`).
- Proof files: `bank-rules`, `stock`, `pay`, `release`, `sync`, `gates`, `caps`, `housekeeping`, each `tests/checkout/<name>.test.ts`.

## Fixture: real format, alien content

- Clock starts at `1767225600000` (2026-01-01T00:00Z) and moves only when a proof moves it. "+16 min" means one hold has ended.
- Stock, set with `add_units`: `proof-amp` 1, `proof-cable` 2, `proof-fuse` 5.
- Catalog: `proof-amp` "Proof Amp" 100000; `proof-cable` "Proof Cable" 25000; `proof-fuse` "Proof Fuse" 3999; `proof-ghost` "Proof Ghost" no price.
- Shipping quote `{ method: "proof-courier", grosz: 2500 }`.
- Buyer one: `one@proof.invalid`, "Proof One", `+48 500 000 001`, ipHash `ip-one`, address `{ regionCode: "PL", postalCode: "00-001", street: "Proofowa", streetNumber: "1", city: "Proofów" }`. Buyer two: `two@proof.invalid`, "Proof Two", `+48 500 000 002`, `ip-two`, the same address with streetNumber "2".
- Bot token `pass` passes, any other fails. Cron secret `proof-cron`. The bank's valid event signature is `proof-signed`.
- Totals by hand: amp ×1 = 100000 + 2500 = **102500**. amp ×1 + fuse ×2 = 100000 + 7998 + 2500 = **110498**. fuse ×1 = **6499**. cable ×1 = **27500**.
- Unless a proof says otherwise, a Pay uses a new idemKey, `sessionOrderId: null`, the bot token `pass` and the right expected total.

## Proofs

### 0. Does the bank stand-in keep Stripe's rules? `bank-rules`
- The same idempotency key twice gives one payment; a new key gives a second.
- Cancel an unpaid payment → canceled; `succeed` it afterwards → throws `refused`, stays canceled.
- `succeed` a payment, then cancel → throws `refused`, stays succeeded.
- While dark, every method throws `unavailable`; after `light()` the same call works.
- `readEvent` with a wrong signature throws `refused`; with `proof-signed` it returns `{ type, paymentId }`.
Cannot lie: each rule is tried on both sides, allowed and refused.

### 1. Is one unit never held by two orders? `stock`
- Buyer one pays amp ×1 → ok. Buyer two pays amp ×1 → `{ ok: false, reason: "held", heldUntil: start + 15 min }`. amp `free` = 0; exactly one order has an amp line.
- `update offers set free = -1 where id = 'proof-amp'` throws.
Cannot lie: buyer two's request differs only in key, contact and address, so only the hold can refuse it.

### 2. Does a refused Pay leave stock and orders untouched? `stock`
- Buyer one pays amp ×1 + cable ×3 (cable has 2) → reason `sold`. After it: amp `free` 1, cable `free` 2, no order rows, no `createPayment` call.
- Control: buyer one then pays amp ×1 → ok.
Cannot lie: the control shows the amp line alone succeeds, so the refusal undid a hold it had taken.

### 3. Is the order saved before its payment, and does the payment carry the whole order? `pay`
- Buyer one pays amp ×1 + fuse ×2. The `onCreate` hook reads the order row while the bank is being called: state `awaiting_payment`.
- The payment: amount 110498, currency `pln`, idempotency key = order id, metadata `order_id` = order id, `lines` = `proof-amp:1:100000,proof-fuse:2:3999`, `ship` = `proof-courier:2500`, `ship_to` parses to buyer one's address; shipping name "Proof One", phone `+48 500 000 001`, buyer one's address; receiptEmail `one@proof.invalid`. The order's `stripe_pi` is the payment id.
Cannot lie: the hook reads the database at the moment the bank is called, so a shop that saves after paying shows no row.

### 4. Is the charge exactly the server's total, and is any other shown total refused? `pay`
- Proof 3's payment amount is 110498.
- Buyer two pays fuse ×1 showing 6498 → `{ ok: false, reason: "total_changed", total: 6499 }`; fuse `free` unchanged; no new payment.
- Buyer two pays proof-ghost ×1 → reason `no_price`; nothing held; no payment.
Cannot lie: the shown total is off by one grosz only, and prices come from the catalog stand-in, which the buyer's input never reaches.

### 5. Does a retried Pay make no second order or payment? `pay`
- Buyer one pays amp ×1 twice with the same idemKey → both ok, same order id, same client secret, one `createPayment` call.
- The same idemKey with basket fuse ×1 → reason `key_reused`.
- `select attach_pi(<that order>, 'pi_other')` → false; the order's `stripe_pi` is unchanged.
Cannot lie: the bank counts `createPayment` calls, so a second payment shows 2.

### 6. Does changing the basket hand the held units to the new order with no gap? `pay`
- Buyer one pays amp ×1 (order O1, unpaid), then pays amp ×1 + fuse ×1 with `sessionOrderId` O1 → ok, order O2. O1's payment is canceled at the bank; O1 is expired; O2 holds amp and fuse; amp `free` 0.
- Right after, buyer two pays amp ×1 → reason `held`.
- Variant: O1's payment succeeded before the change → reason `paid_already`; O1 paid; nothing new held; no new payment.
Cannot lie: amp has one unit, so O2 can hold it only if O1's unit passed to it.

### 7. Does a Pay blocked only by an ended hold release it and succeed? `pay`
- Buyer one holds amp (O1, unpaid). Clock +16 min. Buyer two pays amp ×1 → ok; O1's payment canceled; O1 expired; buyer two's order holds amp.
- Control: without moving the clock, the same Pay → reason `held`.
- Variant: O1's payment succeeded, clock +16 min, buyer two pays amp ×1 → reason `sold`; O1 paid.
Cannot lie: the control shows the same Pay is refused while the hold lives.

### 8. Do units come back only when the payment can no longer happen? `release`
Each row: buyer one holds amp (order O, payment P), then `releaseOrder(O)`.

| Setup | Answer | O's state | amp `free` |
|---|---|---|---|
| P unpaid | `expired` | expired | 1 |
| P succeeded | `paid` | paid | 0 |
| P processing | `held` | awaiting_payment | 0 |
| bank dark | `held` | awaiting_payment | 0 |
| no P (the bank was dark during Pay, then lit) | `expired` | expired | 1 |

Cannot lie: every row starts from the same held state and the expected `free` differs between rows, so a shop that always or never frees fails a row.

### 9. Does an expired order keep no personal data? `release`
- Buyer one holds amp: email, name, phone, ship_to and ip_hash are set. Release with P unpaid → all five are null.
- Buyer two pays cable ×1, P succeeds, `syncOrder(P)` → paid: email, name, phone, ship_to kept; ip_hash null.
Cannot lie: the columns are read as set before the release.

### 10. Does an order become paid only from the bank's read, exactly once? `sync`
- Buyer one pays amp ×1. `checkOrder` → `awaiting_payment`.
- The bank succeeds P. `checkOrder` → `paid`; `money` holds one row: charge, +102500.
- `syncOrder(P)` three times and `handleStripeEvent` with `payment_intent.succeeded` twice → still that one row; still paid.
- On another awaiting order of 102500: `select mark_paid(<order>, 'ch_wrong', 102499, <now>)` throws; the order stays awaiting.
Cannot lie: the first check runs before the bank succeeds, so a shop that trusts anything but the bank shows paid too early.

### 11. Does an order's state only move forward? `sync`
- An expired order (P canceled): `select mark_paid(<order>, 'ch_1', 102500, <now>)` throws; state expired; amp `free` 1.
- A paid order: `select mark_expired(<order>, <now>)` → false; state paid; amp `free` 0.
Cannot lie: both calls are direct and well-formed, so only the state rule can refuse them.

### 12. Is each money movement recorded exactly once? `sync`
- Paid order (amp, 102500). Bank moves: refund `re_1` −30000; refund_failed `re_1` +30000; dispute `txn_1` −102500; dispute `txn_2` +102500.
- `syncOrder(P)` → `money` is exactly: charge +102500; refund −30000 `re_1`; refund_failed +30000 `re_1`; dispute −102500 `txn_1`; dispute +102500 `txn_2`. Sum 102500.
- `syncOrder(P)` again and one event per move → still those 5 rows.
Cannot lie: the rows are compared to a hand-written list, so a missing, doubled or wrongly signed row shows.

### 13. Does every gate refuse before the database or the bank is touched? `gates`
- `pay` with bot token `fail` → `{ ok: false, reason: "bot" }`; 0 statements; 0 bank calls.
- `handleStripeEvent(body, "forged")` → 400; 0 statements.
- `runHousekeeping("Bearer wrong")` → 401 and `runHousekeeping(null)` → 401; 0 statements; 0 bank calls.
- Controls: the same three with `pass`, `proof-signed` and `Bearer proof-cron` each run at least one statement.
Cannot lie: each refused call is paired with an accepted one that reaches the database, so the counter is shown to count.

### 14. Are holds capped? `caps`
- fuse set to 10. Buyer one pays fuse ×6 → reason `too_many_units`; fuse ×5 → ok.
- ipHash `ip-one`: three Pays of fuse ×1 → ok; a fourth → reason `too_many_holds`. Buyer two at that moment → ok. Clock +16 min → buyer one's next Pay → ok.
- Buyer one pays fuse ×1 (P). The bank records 4 failed charges, then `handleStripeEvent` with `payment_intent.payment_failed` → order still awaiting. A 5th failed charge and the event → P canceled, order expired, the unit back in fuse `free`.
Cannot lie: each refusal is tried on a full shelf beside a control that succeeds.

### 15. Does housekeeping put things right and report what needs a human? `housekeeping`
- Clean: one paid order and one live hold → `{ status: 200, findings: [] }`.
- Lost order: the bank holds a succeeded payment made by no Pay: amount 27500, metadata `order_id` `00000000-0000-4000-8000-000000000009`, `lines` `proof-cable:1:25000`, `ship` `proof-courier:2500`, `ship_to` buyer two's address; shipping buyer two; receiptEmail `two@proof.invalid`. After housekeeping: that order is paid with one line (proof-cable, 1, 25000, "Proof Cable") and one charge row +27500; cable `free` 2 → 1; findings include `rebuilt 00000000-0000-4000-8000-000000000009`; status 500.
- Short: the same, but its line is `proof-amp:1:100000` and amp's only unit is already in another paid order → rebuilt; findings include `short proof-amp 1`; status 500.
- Ended hold: an order whose hold ended (clock +16 min), P unpaid → expired, unit back, no finding.
- Lost refund: a paid order's refund `re_9` −10000 is missing from `money` → recorded; no finding.
- Broken stock: `update offers set free = free + 1 where id = 'proof-fuse'` → findings include `stock proof-fuse`; status 500.
Cannot lie: the clean run must answer 200 with no findings, so a housekeeping that always reports is caught; each broken case sits on top of the clean state.

## Not proven here, and why

- Card data never reaches us: Stripe's iframe holds it; no input type or table of ours has a card field.
- The check route's gate: the order id comes only from the encrypted session cookie, which the route reads before anything else.
- The app's database user may only EXECUTE functions: a grant in `schema.sql`, read by eye.
- Free-plan limits and the firewall rule: provider settings, not code.
