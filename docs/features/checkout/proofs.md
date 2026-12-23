[Back: Checkout](README.md)
# Checkout proofs

Scope: proves the locked design ([design.md](design.md)) on stock, money and gates, written before the build. Looks, wording, emails and the old flow are outside it.

Run: `npm run proof:checkout-sql`. It runs proofs 0–15 with `node:test` on this machine, with no network and no setup; exit 0 means every proof said yes. Proof 16 needs many real connections, so it runs on its own (`npm run proof:checkout-race`) against a real Postgres: in CI, a Postgres service container.
Now: proof 0 passes; it tests the stand-in bank, not the shop. Proofs 1–15 are written in the build's last step, after the commands exist, because the import gate refuses an import of a module that does not exist yet. Their writers see only this file, never the code, so a proof still cannot be shaped to the build.

## Why a yes can be trusted

- **Real database.** Postgres runs inside the proof (PGlite) with the real `features/checkout/adapters/neon/schema.sql`. Nothing stands in for the database.
- **Stand-ins only for outside systems**: the bank (Stripe), the bot check (Turnstile), the catalog (Sanity prices) and the clock. Proof 0 shows the bank stand-in keeps Stripe's rules before any shop proof is believed.
- **Expected values are written by hand** from the design. The shop is never asked what the right answer is.
- **Every refusal has a control**: the same call with one thing changed succeeds, so the refusal can only come from its own reason.
- **Same run, same verdicts**: no network, no real time, no random outcome. Every test starts from a fresh database and fresh stand-ins.

## Shape (SOLID)

- One claim per test; one outside system per stand-in.
- Commands take their ports first, then their input (organizational pattern §2): `pay(ports, input)`. Proofs pass the in-proof database and the stand-ins; production passes the real adapters (`server.ts`).
- The stand-ins keep the real contracts, so they can replace the real adapters. Bank errors carry `kind` (`"unavailable"` or `"refused"`); commands read `kind`, never `instanceof`, so the stand-ins import no app code.
- A new case is a new test, never a change to a helper.

## Files

- `tests/checkout/postgres.mjs`: `startDatabase()` returns `{ sql, statements }`. `sql(text, params)` runs one statement on a fresh in-memory PGlite that has run `schema.sql`, and returns its rows. `statements()` counts the `sql` calls so far. A missing schema throws `schema not built yet: features/checkout/adapters/neon/schema.sql`.
- `tests/checkout/stand-ins.mjs`: `clock(start)` (`now()` in epoch ms, `advance(ms)`), `botCheck()`, `catalog(table)`, `bank(clock)`. Each records its port calls in `calls`.
  - The bank is design.md §13's `Bank` with Stripe's rules (proof 0). Payments are `pi_1`, `pi_2`, … in creation order, with client secret `pi_1_secret` and, once succeeded, charge `ch_1`.
  - Stripe's side, not recorded in `calls`: `succeed(id)`, `fail(id)` (one failed charge), `process(id)`, `dark()` and `light()` (no answers, then answers again), `addMove(move)` (a refund or dispute), `seed(payment)`, `event(type, paymentId)` (a signed body), `peek(id)`, and `onCreate` (runs inside `createPayment`, before the payment exists).
- `tests/checkout/fixture.mjs`: the fixture below; `world()` (a fresh database with the fixture stock, fresh stand-ins and the cron secret); `payInput(buyer, lines, expectedTotal, extra)` (a Pay input with a new idemKey; `lines` as `{ offerId: qty }`).
- Proof files: `bank-rules`, `stock`, `pay`, `release`, `sync`, `gates`, `caps`, `housekeeping`, `race`, each `tests/checkout/<name>.test.ts`.

## Fixture: real format, alien content

- Clock starts at `1767225600000` (2026-01-01T00:00Z) and moves only when a proof moves it. "+16 min" means one hold has ended.
- Stock, set with `add_units`: `proof-amp` 1, `proof-cable` 2, `proof-fuse` 5.
- Catalog: `proof-amp` "Proof Amp" 100000; `proof-cable` "Proof Cable" 25000; `proof-fuse` "Proof Fuse" 3999; `proof-ghost` "Proof Ghost" no price.
- Shipping quote `{ method: "proof-courier", grosz: 2500 }`.
- Buyer one: `one@proof.invalid`, "Proof One", `+48 500 000 001`, ipHash `ip-one`, address `{ regionCode: "PL", postalCode: "00-001", street: "Proofowa", streetNumber: "1", city: "Proofów" }`. Buyer two: `two@proof.invalid`, "Proof Two", `+48 500 000 002`, `ip-two`, the same address with streetNumber "2".
- Bot token `pass` passes, any other fails. Cron secret `proof-cron`. The bank's valid event signature is `proof-signed`.
- A payment that isn't ours: `pi_foreign`, succeeded, 5000, metadata `{}`, no shipping, charge `ch_foreign`, created = start in seconds.
- Totals by hand (items + 2500 shipping): amp ×1 **102500** · amp ×1 + fuse ×2 **110498** · amp ×1 + fuse ×1 **106499** · amp ×1 + cable ×3 **177500** · cable ×1 **27500** · fuse ×1 **6499** · fuse ×5 **22495** · fuse ×6 **26494**.
- A Pay uses a new idemKey, `sessionOrderId: null`, the bot token `pass` and the right total, unless the proof says otherwise. P is the order's payment.
- Each bullet and each table row is its own test with a fresh world. A bullet that starts with "Then" continues the bullet above in the same test.

## Proofs

### 0. Does the bank stand-in keep Stripe's rules? `bank-rules`
- The same idempotency key twice gives one payment; a new key gives a second.
- A repeated key answers with the first response, even after the payment succeeded; `peek` shows it succeeded.
- The same key with another amount throws `refused`; with the first amount it answers again.
- Cancel an unpaid payment → canceled. `succeed` it afterwards → throws `refused`; it stays canceled.
- `succeed` a payment, then cancel it → throws `refused`; it stays succeeded.
- `process` a payment, then cancel it → throws `refused`; it stays processing.
- While dark, every bank method except `readEvent` (a local signature check) throws `unavailable`; after `light()` the same calls work.
- `readEvent` with a wrong signature throws `refused`; with `proof-signed` it returns `{ type, paymentId }`.
Cannot lie: each rule is tried on both sides, allowed and refused.

### 1. Is one unit never held by two orders? `stock`
- Buyer one pays amp ×1 → ok. Buyer two pays amp ×1 → reason `held`, heldUntil start + 15 min. amp `free` 0; exactly one order line holds amp.
- Then `update offers set free = -1 where id = 'proof-amp'` throws.
Cannot lie: buyer two's Pay differs only in key, contact and address, so only the hold can refuse it.

### 2. Does a refused Pay leave stock and orders untouched? `stock`
- Buyer one pays amp ×1 + cable ×3 (cable has 2) → reason `sold`. amp `free` 1, cable `free` 2, no orders, no `createPayment` call.
- Then buyer one pays amp ×1 → ok.
Cannot lie: the last Pay shows the amp line alone succeeds, so the refusal undid a hold it had taken.

### 3. Is the order saved before its payment, and does the payment carry the whole order? `pay`
- Buyer one pays amp ×1 + fuse ×2. Inside `createPayment`, `onCreate` reads the order whose id is the idempotency key: state `awaiting_payment`. The payment: amount 110498; idempotency key and metadata `order_id` = the order id; metadata `lines` `proof-amp:1:100000,proof-fuse:2:3999`, `ship` `proof-courier:2500`, `ship_to` buyer one's address as JSON; shipping "Proof One", `+48 500 000 001`, buyer one's address; receiptEmail `one@proof.invalid`. The order's `stripe_pi` is `pi_1`; the Pay returns client secret `pi_1_secret` and total 110498.
Cannot lie: the hook reads the database at the moment the bank is called, so a shop that saves after paying shows no row.

### 4. Is a total other than the server's refused? `pay`
- Buyer two pays fuse ×1 showing 6498 → reason `total_changed`, total 6499; fuse `free` 5; no payment.
- Then buyer two pays fuse ×1 showing 6499 → ok; the payment's amount is 6499.
- Buyer two pays proof-ghost ×1 showing 2500 → reason `no_price`; every `free` unchanged; no payment.
Cannot lie: the shown total is off by one grosz only, and prices come from the catalog stand-in, which the buyer's input never reaches.

### 5. Does a retried Pay make no second order or payment? `pay`
- Buyer one sends the same Pay for amp ×1 twice (same idemKey), the second time with the first's order as `sessionOrderId`, as after a reload → both ok, same order id, same client secret; one `createPayment` call; no `cancelPayment` call.
- Then the same idemKey with basket fuse ×1 → reason `key_reused`.
- Then `select attach_pi(<that order>, 'pi_other')` → false; the order's `stripe_pi` stays `pi_1`.
- Then `succeed(P)` and `syncOrder(ports, P)`; the first Pay once more → reason `paid_already`; still one `createPayment` call.
- Buyer one pays amp ×1 (O1). Clock +16 min; `releaseOrder` → expired. Then the same Pay once more (same idemKey) → ok with a new order; amp `free` 0.
Cannot lie: the bank counts `createPayment` and `cancelPayment` calls, so a second payment or a canceled first one shows; the last bullet shows that only expiry frees a key.

### 6. Does changing the basket hand the held units to the new order with no gap? `pay`
- Buyer one pays amp ×1 (order O1, unpaid), then amp ×1 + fuse ×1 with `sessionOrderId` O1 → ok, a new order O2. O1's payment is canceled at the bank; O1 is expired; O2's lines are amp ×1 and fuse ×1; amp `free` 0, fuse `free` 4.
- Then buyer two pays amp ×1 → reason `held`.
- Buyer one pays amp ×1 (O1) and O1's payment succeeds. Buyer one then pays amp ×1 + fuse ×1 with `sessionOrderId` O1 → reason `paid_already`; O1 paid; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
- The same, but O1's payment is processing (`process(P)`) → reason `processing`; O1 stays awaiting_payment; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
- The same, but the bank doesn't answer (`dark()`) → reason `bank_unavailable`; O1 stays awaiting_payment; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
Cannot lie: amp has one unit, so O2 can hold it only if O1's unit passed to it; the last three bullets show a payment that may still happen is never replaced.

### 7. Does a Pay blocked only by an ended hold release it and succeed? `pay`
- Buyer one pays amp ×1 (O1, unpaid). Clock +16 min. Buyer two pays amp ×1 → ok; O1's payment is canceled; O1 is expired; buyer two's order has the amp line.
- The same without moving the clock → buyer two gets reason `held`.
- Buyer one pays amp ×1 (O1) and O1's payment succeeds. Clock +16 min. Buyer two pays amp ×1 → reason `sold`; O1 paid.
Cannot lie: the second bullet shows the same Pay is refused while the hold lives.

### 8. Do units come back only when the payment can no longer happen? `release`
Each row: buyer one pays amp ×1 (order O, payment P), the row's setup, then `releaseOrder(ports, O)`.

| Setup | Answer | O's state | amp `free` |
|---|---|---|---|
| none: P unpaid | `expired` | expired | 1 |
| `succeed(P)` | `paid` | paid | 0 |
| `process(P)` | `held` | awaiting_payment | 0 |
| `dark()` | `held` | awaiting_payment | 0 |
| the bank was dark during the Pay (reason `bank_unavailable`, so no P), then `light()` | `expired` | expired | 1 |

Cannot lie: every row starts from the same held unit and the expected `free` differs between rows, so a shop that always or never frees fails a row.

### 9. Does an expired order keep no personal data? `release`
- Buyer one pays amp ×1: email, name, phone, ship_to and ip_hash hold buyer one's values. Then `releaseOrder` (P unpaid) → all five are null.
- Buyer two pays cable ×1: ip_hash is `ip-two`. Then `succeed(P)` and `syncOrder(ports, P)` → paid; email, name, phone and ship_to keep buyer two's values; ip_hash is null.
Cannot lie: each column is read holding its value before the change.

### 10. Does an order become paid only from the bank's read, exactly once? `sync`
- Buyer one pays amp ×1. A signed `payment_intent.succeeded` event for P arrives before the bank succeeded P → 200; still awaiting_payment; no `money` row. Then `succeed(P)` and the same event → 200; paid; `money` holds one row: charge, +102500, `ch_1`. Then `syncOrder` three times and the event twice more → still that one row; still paid.
- Buyer one pays amp ×1. `select mark_paid(<order>, 'ch_wrong', 102499, <now>)` throws; the order stays awaiting_payment. Then the same with 102500 → `paid`.
- `seed` the payment that isn't ours; its `payment_intent.succeeded` event → 200; no order exists.
Cannot lie: the first event is signed and says "succeeded" before the bank did, so a shop that trusts the event instead of reading the bank shows paid too early; the foreign payment shows orders come only from our own metadata.

### 11. Does an order's state only move forward? `sync`
- Buyer one pays amp ×1; `releaseOrder` (P unpaid) → expired. Then `select mark_paid(<order>, 'ch_1', 102500, <now>)` throws; state expired; amp `free` 1.
- Buyer one pays amp ×1; `succeed(P)`; `syncOrder` → paid. Then `select mark_expired(<order>, <now>)` → false; state paid; amp `free` 0.
Cannot lie: both calls are direct and well-formed, so only the state rule can refuse them.

### 12. Is each money movement recorded exactly once? `sync`
- Buyer one pays amp ×1; `succeed(P)`; `syncOrder` → paid. The bank adds moves for P: refund `re_1` −30000; refund_failed `re_1` +30000; dispute `txn_1` −102500; dispute `txn_2` +102500. Then `syncOrder` → `money`, read sorted by stripe_id then kind, is exactly: charge +102500 `ch_1`; refund −30000 `re_1`; refund_failed +30000 `re_1`; dispute −102500 `txn_1`; dispute +102500 `txn_2`; sum 102500. Then `syncOrder` again and one event per move (`charge.refunded`, `charge.refund.updated`, `charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`) → still those 5 rows.
Cannot lie: the rows are compared to a hand-written list, so a missing, doubled or wrongly signed row shows.

### 13. Does every gate refuse before the database or the bank is touched? `gates`
- `pay` with bot token `fail` → reason `bot`; no new statement; no bank call. Then with `pass` → at least one new statement.
- Buyer one pays amp ×1. `handleStripeEvent` with a `payment_intent.succeeded` body for P and signature `forged` → 400; no new statement. Then with `proof-signed` → 200 and at least one new statement.
- `runHousekeeping` with `Bearer wrong` → 401 and with `null` → 401; no new statement; no bank call. Then with `Bearer proof-cron` → at least one new statement.
Cannot lie: each refused call is paired with an accepted one that reaches the database, so the counter is shown to count.

### 14. Are holds capped? `caps`
- `add_units('proof-fuse', 5)` (fuse 10). Buyer one pays fuse ×6 → reason `too_many_units`. Then fuse ×5 → ok.
- Buyer one pays fuse ×1 three times → ok each. Then a fourth time → reason `too_many_holds`. Then buyer two pays fuse ×1 → ok. Then clock +16 min; buyer one pays fuse ×1 → ok.
- Buyer one pays fuse ×1. P gets 4 failed charges, then `handleStripeEvent` with `payment_intent.payment_failed` → the order stays awaiting_payment. Then a 5th failed charge and the event again → P canceled; the order expired; fuse `free` 5.
Cannot lie: each refusal sits beside a Pay that succeeds with one thing changed.

### 15. Does housekeeping put things right and report what needs a human? `housekeeping`
Every test runs `runHousekeeping(ports, "Bearer proof-cron")` after its setup and names its findings exactly, in order. The lost payment L is one no Pay made, seeded into the bank: id `pi_lost`, succeeded, currency `pln`, metadata `order_id` `00000000-0000-4000-8000-000000000009`, `ship` `proof-courier:2500`, `ship_to` buyer two's address as JSON; shipping and receiptEmail buyer two's; charge id `ch_lost`; created = start in seconds.
- Clean: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); buyer two pays fuse ×1 (a live hold); the bank also holds the payment that isn't ours → status 200, findings `[]`; still 2 orders.
- Lost order: seed L with `lines` `proof-cable:1:25000`, amount and charge 27500 → order `…0009` is paid with one line (proof-cable, 1, 25000, "Proof Cable") and one money row: charge +27500 `ch_lost`; cable `free` 1; findings `rebuilt 00000000-0000-4000-8000-000000000009`; status 500.
- Short: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid). Seed L with `lines` `proof-amp:1:100000`, amount and charge 102500 → order `…0009` paid; findings `rebuilt 00000000-0000-4000-8000-000000000009`, then `short proof-amp 1`; status 500.
- Ended hold: buyer one pays amp ×1 (P unpaid); clock +16 min → the order expired; amp `free` 1; status 200, findings `[]`.
- Lost refund: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); the bank adds refund `re_9` −10000 for P and sends no event → `money` gains refund −10000 `re_9`; status 200, findings `[]`.
- Broken stock: `update offers set free = free + 1 where id = 'proof-fuse'` → findings `stock proof-fuse`; status 500.
- Broken ledger: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); then `delete from money` → findings `charge <that order>`; status 500.
Cannot lie: the clean run must answer 200 with no findings, so a housekeeping that always reports is caught; every other run names its findings exactly, so a missing or extra one shows.

### 16. Does a real rush sell each unit once? `race`
Runs against a real Postgres that has run `schema.sql`; each call has its own connection and all start together.
- 20 `reserve` calls for amp ×1 at once, each with its own idem_key and ip_hash → exactly 1 ok and 19 refused `held`; amp `free` 0; one order line holds amp.
- 10 `reserve` calls at once with the same idem_key, ip_hash and body → all 10 ok with one order id; one order exists.
Cannot lie: the calls overlap on separate connections, so a hold that reads and then writes sells amp twice; the 19 refusals show the calls really reached the database.

## Not proven here, and why

- Card data never reaches us: Stripe's iframe holds it; no input type or table of ours has a card field.
- After paying, the browser empties only its own session: no database and no Stripe write; seen in the live check.
- The app's role may only EXECUTE functions: a grant in `schema.sql`, read by eye.
- The address step's email field: a form, seen in the live check.
- Free-plan limits, the firewall rule and the webhook's event list: provider settings, not code.
