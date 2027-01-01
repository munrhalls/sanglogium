[Back: Checkout](README.md)
# Checkout proofs

Scope: proves the design ([design.md](design.md)) on stock, money and gates, written before the build. Looks, wording, emails and the old flow are outside it.

Run: `npm run proof:checkout`. It runs proofs 0–19 with `node:test` on this machine, with no network and no setup, in about a second; exit 0 means every proof said yes. The same script also runs the kept address and shipping step proofs. CI runs the same on every pull request.
Proofs 1–18 are written in the build's last step, after the commands exist, because the import gate refuses an import of a module that does not exist yet. Their writers see only this file, the harness and the stand-ins, never the shop's code, so a proof cannot be shaped to the build.

## Why a yes can be trusted

- **Real database.** libSQL, the engine behind Turso, runs inside the proof with the real `schema.sql` and `shipments.sql` of `features/checkout/adapters/turso`, through `@libsql/client`, the same client library production uses (in memory instead of over HTTP), with foreign keys switched off, so a yes shows the schema's own rules keep stock and money right. Nothing stands in for the database.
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

- `tests/checkout/database.mjs`:
  - `startDatabase()` returns `{ db, sql, statements }` on a fresh in-memory database that has run `schema.sql` and `shipments.sql`. `db` is design.md §13's `Db`, given to `createStore`. `sql(text, args)` runs one statement and returns its rows as plain objects; it throws what the database throws. `statements()` counts every `execute` and `batch` call made through `db` or `sql` so far.
  - `startSharedDatabase(n)` returns `{ dbs, sql }`: `n` separate connections (`dbs`) to one fresh database file in the system's temp folder, which has run `schema.sql` and `shipments.sql`.
  - A missing file throws `schema not built yet: features/checkout/adapters/turso/<file>`.
- `tests/checkout/stand-ins.mjs`: `clock(start)` (`now()` in epoch ms, `advance(ms)`), `botCheck()`, `catalog(table)`, `bank(clock)`. Each records its port calls in `calls`.
  - The bank is design.md §13's `Bank` with Stripe's rules (proof 0). Payments are `pi_1`, `pi_2`, … in creation order, with client secret `pi_1_secret` and, once succeeded, charge `ch_1`.
  - Stripe's side, not recorded in `calls`: `succeed(id)`, `process(id)`, `dark()` and `light()` (no answers, then answers again), `addMove(move)` (a refund or dispute), `seed(payment)`, `event(type, paymentId)` (a signed body), `peek(id)`, and `onCreate` (runs inside `createPayment`, before the payment exists).
- `tests/checkout/fixture.mjs`: the fixture below; `world(createStore)` (a fresh database with the fixture stock, the store built by the `createStore` the proof hands it, fresh stand-ins, `ports` and the cron secret; tooling never imports the runtime, organizational pattern A2, so each proof file imports `createStore` and passes it); `sharedWorld(createStore, n)` (the fixture stock on `startSharedDatabase(n)`, one store per connection); `payInput(buyer, lines, expectedTotal, extra)` (a Pay input with a new idemKey; `lines` as `{ offerId: qty }`).
- Proof files: `bank-rules`, `stock`, `pay`, `release`, `sync`, `gates`, `caps`, `housekeeping`, `race`, `bank-adapter`, `wiring`, each `tests/checkout/<name>.test.ts`.

## Fixture: real format, alien content

- Clock starts at `1767225600000` (2026-01-01T00:00Z) and moves only when a proof moves it. "+16 min" means one hold has ended.
- Stock, set with `store.addUnits`: `proof-amp` 1, `proof-cable` 2, `proof-fuse` 5.
- Catalog: `proof-amp` "Proof Amp" 100000; `proof-cable` "Proof Cable" 25000; `proof-fuse` "Proof Fuse" 3999; `proof-ghost` "Proof Ghost" no price; `proof-new` "Proof New" 5000, never stocked (no offer).
- Shipping quote `{ method: "proof-courier", grosz: 2500 }`.
- Buyer one: `one@proof.invalid`, "Proof One", `+48 500 000 001`, ipHash `ip-one`, address `{ regionCode: "PL", postalCode: "00-001", street: "Proofowa", streetNumber: "1", city: "Proofów" }`. Buyer two: `two@proof.invalid`, "Proof Two", `+48 500 000 002`, `ip-two`, the same address with streetNumber "2".
- Bot token `pass` passes, any other fails. Cron secret `proof-cron`. The bank's valid event signature is `proof-signed`.
- A payment that isn't ours: `pi_foreign`, succeeded, 5000, metadata `{}`, no shipping, charge `ch_foreign`, created = start in seconds.
- Totals by hand (items + 2500 shipping): amp ×1 **102500** · amp ×1 + fuse ×2 **110498** · amp ×1 + fuse ×1 **106499** · amp ×1 + cable ×3 **177500** · cable ×1 **27500** · fuse ×1 **6499** · fuse ×5 **22495** · fuse ×6 **26494**.
- A Pay uses a new idemKey, `sessionOrderId: null`, the bot token `pass` and the right total, unless the proof says otherwise. P is the order's payment. `now` is the clock's time.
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
- `readEvent` with a wrong signature rejects with `refused`; with `proof-signed` it resolves to `{ type, paymentId }`.
Cannot lie: each rule is tried on both sides, allowed and refused.

### 1. Is one unit never held by two orders? `stock`
- Buyer one pays amp ×1 → ok. Buyer two pays amp ×1 → reason `held`, heldUntil start + 15 min. amp `free` 0; exactly one order line holds amp.
- Then `update offers set free = -1 where id = 'proof-amp'` throws a CHECK failure; amp `free` 0. Then `update order_lines set qty = 2` throws `lines_are_final` and `delete from order_lines` throws `lines_are_final`; still one order line holds amp, at qty 1.
Cannot lie: buyer two's Pay differs only in key, contact and address, so only the hold can refuse it; the raw statements show the database itself refuses an oversell and a changed or deleted line.

### 2. Does a refused Pay leave stock and orders untouched? `stock`
- Buyer one pays amp ×1 + cable ×3 (cable has 2) → reason `sold`. amp `free` 1, cable `free` 2, no orders, no `createPayment` call.
- Then buyer one pays amp ×1 → ok.
- Buyer one pays proof-new ×1 showing 7500 → reason `unknown_offer`; no orders; no `createPayment` call.
- Buyer one pays fuse ×1.5 showing 8498.5 → throws a CHECK failure; fuse `free` 5; no orders; no `createPayment` call. Then `store.addUnits('proof-fuse', 0.5)` throws a CHECK failure; fuse `free` 5.
Cannot lie: the last Pay of the first bullet shows the amp line alone succeeds, so the refusal undid a hold it had taken; proof-new has a valid price, so only the missing offer can refuse it.

### 3. Is the order saved before its payment, and does the payment carry the whole order? `pay`
- Buyer one pays amp ×1 + fuse ×2. Inside `createPayment`, `onCreate` reads the order whose id is the idempotency key: state `awaiting_payment`. The payment: amount 110498; idempotency key and metadata `order_id` = the order id; metadata `lines` `proof-amp:1:100000,proof-fuse:2:3999`, `ship` `proof-courier:2500`, `ship_to` buyer one's address as JSON; shipping "Proof One", `+48 500 000 001`, buyer one's address; receiptEmail `one@proof.invalid`. The order's `stripe_pi` is `pi_1`; the Pay returns client secret `pi_1_secret` and total 110498.
Cannot lie: the hook reads the database at the moment the bank is called, so a shop that saves after paying shows no row.

### 4. Is a total other than the server's refused? `pay`
- Buyer two pays fuse ×1 showing 6498 → reason `total_changed`, total 6499; fuse `free` 5; no payment.
- Then buyer two pays fuse ×1 showing 6499 → ok; the payment's amount is 6499. Then `update orders set items_grosz = 3998, total_grosz = 6498 where id = <that order>` throws `order_terms_final`; its total stays 6499.
- Buyer two pays proof-ghost ×1 showing 2500 → reason `no_price`; every `free` unchanged; no payment.
Cannot lie: the shown total is off by one grosz only, and prices come from the catalog stand-in, which the buyer's input never reaches; the raw update keeps total = items + shipping, so only the rule that amounts never change can refuse it.

### 5. Does a retried Pay make no second order or payment? `pay`
- Buyer one sends the same Pay for amp ×1 twice (same idemKey), the second time with the first's order as `sessionOrderId`, as after a reload → both ok, same order id, same client secret; one `createPayment` call; no `cancelPayment` call.
- Then the same idemKey with basket fuse ×1 → reason `key_reused`.
- Then `store.attachPi(<that order>, 'pi_other')` → false, and `update orders set stripe_pi = 'pi_other' where id = <that order>` throws `order_terms_final`; the order's `stripe_pi` stays `pi_1`.
- Then `succeed(P)` and `syncOrder(ports, P)`; the first Pay once more → reason `paid_already`; still one `createPayment` call.
- Buyer one pays amp ×1 (O1). Clock +16 min; `releaseOrder` → expired. Then the same Pay once more (same idemKey) → ok with a new order; amp `free` 0.
- Buyer one pays amp ×1; `succeed(P)`, with no event and no sync; the same Pay again → reason `paid_already` with paymentId P; the order is paid; one `createPayment` call.
- Buyer one pays amp ×1; the bank cancels P on its own (`bank.cancelPayment(P, 'proof-cancel')`); the same Pay again → reason `bank_unavailable`; the order expired; amp `free` 1. Then the same Pay once more → ok with a new order.
Cannot lie: the bank counts `createPayment` and `cancelPayment` calls, so a second payment or a canceled first one shows; the last bullet shows that only expiry frees a key.

### 6. Does changing the basket hand the held units to the new order with no gap? `pay`
- Buyer one pays amp ×1 (order O1, unpaid), then amp ×1 + fuse ×1 with `sessionOrderId` O1 → ok, a new order O2. O1's payment is canceled at the bank; O1 is expired; O2's lines are amp ×1 and fuse ×1; amp `free` 0, fuse `free` 4.
- Then buyer two pays amp ×1 → reason `held`.
- Buyer one pays amp ×1 (O1) and O1's payment succeeds. Buyer one then pays amp ×1 + fuse ×1 with `sessionOrderId` O1 → reason `paid_already`; O1 paid; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
- The same, but O1's payment is processing (`process(P)`) → reason `processing`; O1 stays awaiting_payment; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
- The same, but the bank doesn't answer (`dark()`) → reason `bank_unavailable`; O1 stays awaiting_payment; amp `free` 0, fuse `free` 5; one `createPayment` call in all.
- Buyer one pays amp ×1 (O1); `succeed(P)`; `syncOrder` → paid. Buyer one then pays fuse ×1 with `sessionOrderId` O1 and a new idemKey → reason `paid_already` with paymentId P; no new order; fuse `free` 5; one `createPayment` call in all.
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

- A failed create: buyer one pays amp ×1 while the bank is dark → reason `bank_unavailable`; before any release, the order is already expired and amp `free` is 1.

- Race: buyer one pays amp ×1 with a store whose `attachPi` throws, as when the server stops after the bank made P and before it was saved: the Pay throws, and order O has no payment. `releaseOrder` runs with a store whose first `markExpired` call first sends buyer one's same Pay again (same idemKey, `sessionOrderId` O), which gets P back from the bank (key = order id) and saves it → answer `expired`; P is canceled at the bank; O expired; amp `free` 1.

Cannot lie: every row starts from the same held unit and the expected `free` differs between rows, so a shop that always or never frees fails a row; in the race, a release that expires without checking the payment leaves P payable while amp is free again.

### 9. Does an expired order keep no personal data? `release`
- Buyer one pays amp ×1: email, name, phone, ship_to and ip_hash hold buyer one's values. Then `releaseOrder` (P unpaid) → all five are null.
- Buyer two pays cable ×1: ip_hash is `ip-two`. Then `succeed(P)` and `syncOrder(ports, P)` → paid; email, name, phone and ship_to keep buyer two's values; ip_hash is null.
Cannot lie: each column is read holding its value before the change.

### 10. Does an order become paid only from the bank's read, exactly once? `sync`
- Buyer one pays amp ×1. A signed `payment_intent.succeeded` event for P arrives before the bank succeeded P → 200; still awaiting_payment; no `money` row. Then `succeed(P)` and the same event → 200; paid; `money` holds one row: charge, +102500, `ch_1`. Then `syncOrder` three times and the event twice more → still that one row; still paid.
- Buyer one pays amp ×1. `store.markPaid(<order>, 'ch_wrong', 102499, now)` throws `charge_is_not_total`; the order stays awaiting_payment; no `money` row. Then the same with 102500 → `paid`.
- `seed` the payment that isn't ours; its `payment_intent.succeeded` event → 200; no order exists.
Cannot lie: the first event is signed and says "succeeded" before the bank did, so a shop that trusts the event instead of reading the bank shows paid too early; the foreign payment shows orders come only from our own metadata.

### 11. Does an order's state only move forward? `sync`
- Buyer one pays amp ×1; `releaseOrder` (P unpaid) → expired. Then `store.markPaid(<order>, 'ch_1', 102500, now)` throws `charge_needs_paid_order`; state expired; amp `free` 1; no `money` row.
- Buyer one pays amp ×1; `succeed(P)`; `syncOrder` → paid. Then `store.markExpired(<order>, now, P)` → false; state paid; amp `free` 0.
- Then `update orders set state = 'awaiting_payment' where id = <that order>` throws `state_is_final`; state paid. Then `delete from orders where id = <that order>` throws `orders_are_final`; the order is still there.
Cannot lie: every call is direct and well-formed, so only the state rule can refuse it; the raw statement shows the rule lives in the database, not only in the store.

### 12. Is each money movement recorded exactly once, and never changed? `sync`
- Buyer one pays amp ×1; `succeed(P)`; `syncOrder` → paid. The bank adds moves for P: refund `re_1` −30000; refund_failed `re_1` +30000; dispute `txn_1` −102500; dispute `txn_2` +102500. Then `syncOrder` → `money`, read sorted by stripe_id then kind, is exactly: charge +102500 `ch_1`; refund −30000 `re_1`; refund_failed +30000 `re_1`; dispute −102500 `txn_1`; dispute +102500 `txn_2`; sum 102500. Then `syncOrder` again and one event per move (`charge.refunded`, `charge.refund.updated`, `charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`) → still those 5 rows.
- Then `delete from money` throws `ledger_is_final` and `update money set amount_grosz = 0` throws `ledger_is_final`; still those 5 rows. Then `store.recordMoney('00000000-0000-4000-8000-00000000dead', 'refund', -100, 're_orphan', now)` throws `unknown_order`; still those 5 rows.
Cannot lie: the rows are compared to a hand-written list, so a missing, doubled or wrongly signed row shows; the raw statements show the ledger refuses edits whoever sends them.

### 13. Does every gate refuse before the database or the bank is touched? `gates`
- `pay` with bot token `fail` → reason `bot`; no new statement; no bank call. Then with `pass` → at least one new statement.
- Buyer one pays amp ×1. `handleStripeEvent` with a `payment_intent.succeeded` body for P and signature `forged` → 400; no new statement. Then with `proof-signed` → 200 and at least one new statement.
- `runHousekeeping` with `Bearer wrong` → 401 and with `null` → 401; no new statement; no bank call. Then with `Bearer proof-cron` → at least one new statement.
- `runHousekeeping` with cron secret `""` (unset) and authorization `Bearer ` → 401; no new statement; no bank call.
Cannot lie: each refused call is paired with an accepted one that reaches the database, so the counter is shown to count; the unset secret shows an empty secret matches nothing.

### 14. Are holds capped? `caps`
- `store.addUnits('proof-fuse', 5)` (fuse 10). Buyer one pays fuse ×6 → reason `too_many_units`. Then fuse ×5 → ok.
- Buyer one pays fuse ×1 three times → ok each. Then a fourth time → reason `too_many_holds`. Then buyer two pays fuse ×1 → ok. Then clock +16 min; buyer one pays fuse ×1 → ok.
Cannot lie: each refusal sits beside a Pay that succeeds with one thing changed.

### 15. Does housekeeping put things right and report what needs a human? `housekeeping`
Every test runs `runHousekeeping(ports, "Bearer proof-cron")` after its setup and names its findings exactly, in order. The lost payment L is one no Pay made, seeded into the bank: id `pi_lost`, succeeded, currency `pln`, metadata `order_id` `00000000-0000-4000-8000-000000000009`, `ship` `proof-courier:2500`, `ship_to` buyer two's address as JSON; shipping and receiptEmail buyer two's; charge id `ch_lost`; created = start in seconds.
- Clean: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); buyer two pays fuse ×1 (a live hold); the bank also holds the payment that isn't ours → status 200, findings `[]`; still 2 orders.
- Lost event: buyer one pays amp ×1 and `succeed(P)`, with no event and no sync → the order is paid with one money row: charge +102500 `ch_1`; status 200, findings `[]`.
- Lost order: seed L with `lines` `proof-cable:1:25000`, amount and charge 27500 → order `…0009` is paid with one line (proof-cable, 1, 25000, "Proof Cable") and one money row: charge +27500 `ch_lost`; cable `free` 1; findings `rebuilt 00000000-0000-4000-8000-000000000009`; status 500.
- Short: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid). Seed L with `lines` `proof-amp:1:100000`, amount and charge 102500 → order `…0009` paid; findings `rebuilt 00000000-0000-4000-8000-000000000009`, then `short proof-amp 1`; status 500.
- Bad copy: seed L with `lines` `proof-cable:1:25000` but amount and charge 27499 → findings `failed pi_lost`; no order `…0009`; cable `free` 2; status 500.
- A release that fails: buyer one pays amp ×1 (O, payment P); the bank's copy of P is reseeded as succeeded in another currency (`{ ...bank.peek(P), status: 'succeeded', currency: 'eur', charge: { id: 'ch_1', amount: 102500 } }`), with no sync; clock +16 min; `update offers set free = free + 1 where id = 'proof-fuse'` → findings `failed <O>`, then `failed <P>`, then `stock proof-fuse`; status 500.
- Ended hold: buyer one pays amp ×1 (P unpaid); clock +16 min → the order expired; amp `free` 1; status 200, findings `[]`.
- Lost refund: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); the bank adds refund `re_9` −10000 for P, `at` = start in seconds, and sends no event → `money` gains refund −10000 `re_9`; status 200, findings `[]`.
- Broken stock: `update offers set free = free + 1 where id = 'proof-fuse'` → findings `stock proof-fuse`; status 500.
- Double charge: buyer one pays amp ×1, `succeed(P)`, `syncOrder` (paid); then `insert into money (order_id, kind, amount_grosz, stripe_id, at) values (<that order>, 'charge', 102500, 'ch_double', now)` → findings `charge <that order>`; status 500.
Cannot lie: the clean run must answer 200 with no findings, so a housekeeping that always reports is caught; every other run names its findings exactly, so a missing or extra one shows.

### 16. Does a real rush sell each unit once? `race`
Runs on `startSharedDatabase`: each call has its own connection, and all start together (`Promise.all`), with the fixture stock and `store.reserve` built on its own connection.
- 20 `reserve` calls for amp ×1 at once, each with its own idemKey and ipHash → exactly 1 ok and 19 refused `held`; amp `free` 0; one order line holds amp.
- 10 `reserve` calls at once for fuse ×1 (total 6499) with the same idemKey, ipHash and body → all 10 ok with one order id; one order exists; fuse `free` 4.
Cannot lie: every call reads before any call writes, on separate connections, so a hold that reads and then writes sells amp twice; the 19 refusals show the calls really reached the database; fuse has 5 units, so only the one-live-order-per-key rule, not the stock, can keep the 10 twins to one order.

### 17. Does the real bank adapter keep Stripe's shapes and error kinds? `bank-adapter`
Runs `createBank(stripe, "proof-secret")` (`features/checkout/adapters/stripe/bank.ts`) on a stand-in Stripe client that records each call and answers with objects in Stripe's real format (alien content), and throws the error classes of the `stripe` package. No network.
- `createPayment` sends `paymentIntents.create` amount 6499, currency `pln`, payment_method_types `["card"]`, payment_method_options.card.request_three_d_secure `any`, the metadata as given, shipping name "Proof One", phone `+48 500 000 001` and address line1 `Proofowa 1`, postal_code `00-001`, city `Proofów`, country `PL`, receipt_email `one@proof.invalid`, with idempotency key `key-1`; Stripe's answer maps to a Payment with status `requires_payment_method` and charge null.
- `readPayment` asks for `latest_charge` expanded. A succeeded PaymentIntent whose latest charge succeeded maps to charge `{ id, amount }`, shipping `{ name, phone }`, receiptEmail and created as Stripe gave them; one whose latest charge failed maps to charge null.
- StripeConnectionError, StripeAPIError, StripeRateLimitError and a plain Error from the client each make the adapter throw kind `unavailable`; StripeInvalidRequestError, StripeCardError and StripeIdempotencyError each make it throw kind `refused`.
- `moneyMoves`: a refund of 3000 → refund −3000; a refund of 1000 whose status is `failed` → refund −1000 and refund_failed +1000; a dispute with balance transactions −5000 and +5000 → two dispute moves with those amounts and ids.
- `readEvent`: a bad signature → kind `refused`; `payment_intent.succeeded` → paymentId = the object's id; `charge.refunded`, `charge.refund.updated` and `charge.dispute.funds_withdrawn` → the object's `payment_intent`; any other type → `""`.
Cannot lie: the stand-in client only records and replays; every expected value is written by hand from Stripe's documented shapes, and each error kind is tried with classes on both sides of the line.

### 18. Do the request gate, the receipt and the stock counts hold? `wiring`
Runs `checkoutPay`, `getReceipt`, `withStockCounts` and `hashIp` on the world, with a stand-in session (an object holding the checkout session's fields, recording `save()`) and a stand-in stock-count board (`set` records, `read` answers). The complete session: buyer one's basket `proof-fuse` ×1, address (first name "Proof", last name "One", phone, buyer one's address), email, `shippingCode` "proof-courier", `shippingCost` 2500, `shippingFor` "proof-fuse:1"; the body: a uuid idemKey, bot token `pass`, expectedTotal 6499.
- `checkoutPay` with the complete session and body → status 200, ok; the session's `orderId` is the order's id and `save()` was called.
- Each one change, from the complete session or body → status 400 `bad_request`, no new statement, no bank call: an empty basket; no email; no address; `shippingFor` "proof-fuse:2"; quantity 1.5; quantity 0; a city of 101 characters; the postal code "abc"; the phone "abc"; an address in Germany; the email "one@proof"; an idemKey "x"; expectedTotal 0. With no `CHECKOUT_SECRET` → status 500, no new statement.
- `getReceipt`: a session with neither `orderId` nor `completedOrderId` → `verificationFailed`, no bank call; a succeeded payment whose `order_id` is not the session's → `verificationFailed`; the session's succeeded payment → `succeeded` with lines (title "Proof Fuse", qty 1, unit 3999), ship "proof-courier" 2500, total 6499, buyer one's name, phone, email and address; the same with a catalog that throws → the same receipt with "proof-fuse" as the title.
- `withStockCounts`: after a `markPaid` that answered `paid` for fuse ×1, the board got `[{ id: "proof-fuse", stock: 4 }]`; after `addUnits("proof-amp", 2)`, `[{ id: "proof-amp", stock: 3 }]`; with a board whose `set` throws, `addUnits` still answers.
- `withPaidEmail` with an email service that throws: the first `markPaid` still answers `paid` and handed over the order, a repeat answers `already` and hands over nothing.
- `store.paidOrders(START)`: after buyer one pays fuse ×1 and it is synced paid → one order: its id, total 6499, buyer one's email, name, phone and address, ship method "proof-courier", lines fuse ×1 at 3999 "Proof Fuse"; an awaiting order is not listed.
- `hashIp`: "2001:db8:1:2:aaaa::1" and "2001:db8:1:2:bbbb:cccc:dddd:9" hash alike; "2001:db8:1:3::1" differs; "203.0.113.7" and "203.0.113.8" differ.
Cannot lie: every refusal is one change away from the complete call that succeeds; the stand-ins only record and answer.

### 19. Does the owner page know what is still to send and what lies on the shelf? `stock`
- Buyer one pays fuse ×1, paid. 45 days later `paidOrders(now − 30 days)` still lists it with its payment id and `sent` null. `markSent` with "PROOF0001" → true, and the list shows that number and time, its buyer not emailed yet. 31 days later the list is empty; `ordersById` still finds it, `buyers()` gives its name and email, and `orderSummariesByPi` answers `paid` for its payment and nothing for an unknown one.
- Four paid orders: one refunded in full, one refunded 1000 of 6499, one disputed in full, one untouched → the list shows refunded 6499, refunded 1000, disputed 27500 and nothing. `markSent` → false for the first and the disputed one, true for the second. An insert into `shipments` for the refunded order throws `money_returned`, for an unknown order `order_not_paid`. 31 days later only the untouched one is listed. Then the bank takes all its money back → it stays listed, disputed 27500, and 31 days after that the list is empty.
- `markSent` twice → true, then false, and the first number stays. `markEmailed` with the refused number changes nothing; with the first number the parcel reads emailed. `undoSent` twice → true, then false. Then a new number is taken, not emailed yet. An unpaid order → false.
- Fuse 5: one sold and unsent, two held → free 2, reserved 3. `setShelf` from 4 (it holds 5) → `changed`; from 5 to 2 → `reserved`; nothing moved. From 5 to 7 → free 4; from 7 to 3 → free 0. After the parcel is sent, reserved 2. `setShelf("proof-new", 0, 4)` creates the offer with free 4. `checks()` → no broken rule.
- `withStockCounts`: a refused `setShelf` hands the storefront nothing; a set one hands it `[{ id: "proof-amp", stock: 3 }]`.
Cannot lie: every refusal has a twin that succeeds with one thing changed, and `checks()` recounts the books from the order lines.

## Not proven here, and why

- Card data never reaches us: Stripe's iframe holds it; no input type or table of ours has a card field.
- After paying, the browser empties only its own session: no database and no Stripe write; seen in the live check.
- The Sanity write of the stock counts itself (proof 18 shows what is handed to it): display only, never read by Pay; seen in the live check.
- The address and shipping pages themselves: forms, seen in the live check. What they save is proven by `save` and `rates`.
- Production runs the same engine over HTTP: the proofs use the same client library in memory, and no rule relies on foreign keys, whose setting may differ.
- Free-plan limits and the webhook's event list: provider settings, not code.
