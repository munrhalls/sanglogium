[Back: Checkout](README.md)
# Checkout audit

Scope: the checkout as built in PRs 340–343, judged by a product owner's questions, from the foundation up. Two reviews: the architect's, and an independent read-only reviewer who had not seen the design work. Ratings are 0–10: "built" is the merged state before this audit, "fixed" is after the fixes below.

## The questions (upstream to downstream)

| # | Question | Built | Fixed |
|---|---|---|---|
| 1 | Outcome: does it turn a basket into a paid, complete order shown to the buyer, with everything outside that named as out? | 3 | 8 |
| 2 | Charge: is a buyer never charged without an order, never twice, never a wrong amount, only ever the total they were shown? | 6 | 9 |
| 3 | Stock: is a unit never sold twice, and never held once its payment can no longer happen? | 9 | 9 |
| 4 | Payment truth: is an order paid only on the provider's own record, never on the browser's word or an unverified message? | 10 | 10 |
| 5 | Failure: when the provider, the database, the network or a server stops at any step, is the outcome safe, and does it heal without a human? | 7 | 9 |
| 6 | Abuse: can anyone fake a payment, pay less, act on another buyer's order, hold all stock, test cards, or run internal jobs? | 7 | 8 |
| 7 | Data: does card data never reach us, and is personal data kept only while an order needs it? | 6 | 8 |
| 8 | Buyer: can a guest pay quickly, with the total known up front, a plain sentence for every refusal, strong authentication handled, and a receipt at the end? | 3 | 7 |
| 9 | Fulfilment: does every paid order hold all that is needed to ship it, and does the owner learn of it? | 3 | 7 |
| 10 | Operations: will the owner know when something is wrong, and can the system be set up, restored and reconciled from written steps? | 4 | 8 |
| 11 | Cost and limits: does it run at $0 extra, and is the first limit to break known and acceptable? | 8 | 9 |
| 12 | Proof: can a stranger run one command with no setup and see every promise proven by tests that are steady and cannot pass vacuously? | 7 | 9 |
| 13 | Simplicity: is every part forced by a requirement, in one home, with no dead code, and do the docs say what the code does? | 7 | 9 |
| 14 | Live: is it running on the live site, and has an end-to-end test purchase passed? | 1 | 2 |

What holds without change: only Stripe's own record marks an order paid (4); the schema refuses an oversell, a backward state, an edited ledger and a charge other than the total, and 16 mutations of those rules each turn a proof red (3); every route that reaches the database passes a gate first (6); card data never reaches the app (7); $0 extra (11).

## Attacks and failures found

| # | What | Q | Harm | Decision |
|---|---|---|---|---|
| 1 | The shipping page saves the session while rendering, which Next forbids, so no buyer reaches payment (there since before this build; the step proofs fake `save`) | 1, 8 | buyer cannot finish | fix: the page only reads; choosing a rate fetches the rates again and saves the quote with a signature of the goods it was quoted for; Pay and the payment page refuse a quote for other goods |
| 2 | A paid order whose receipt was never seen, then Pay from a new tab: a second order and a second charge for one basket | 2 | money | fix: a paid order in the session answers `paid_already` with its payment, and the page shows the receipt |
| 3 | A retried Pay hands back the client secret of a payment that already succeeded or was canceled | 2, 8 | buyer cannot finish | fix: succeeded → sync, `paid_already`; canceled → release, `bank_unavailable` (the retry makes a new order) |
| 4 | Stripe fails while creating the payment: the buyer's own hold blocks them for 15 minutes, and Stripe keeps answering the cached failure for that key for 24 hours | 5, 8 | buyer cannot finish | fix: expire the order at once (no payment was saved, so nothing can be paid) |
| 5 | One release that throws stops housekeeping for good, and turns a Pay into a 500 | 5 | heals not | fix: catch per order; housekeeping reports `failed <order id>` |
| 6 | More than 5 of an item is answered "try again", forever | 8 | buyer cannot finish | fix: the request gate checks whole numbers only; `reserve` answers `too_many_units` |
| 7 | The payment page reads cached prices and Pay fresh ones, so a price change loops on `total_changed` | 8 | buyer cannot finish | fix: one fresh price reader for both |
| 8 | Reloading an old receipt empties the current basket | 8 | buyer annoyed | fix: clear only when the receipt's order is the session's open one |
| 9 | Empty or overlong address fields reach Pay; past Stripe's 500-character metadata limit the payment fails while units are held | 8, 9 | order unshippable | fix: the address step checks non-empty, capped fields; Pay checks again |
| 10 | The receipt page fails when Sanity is down | 5 | buyer alarmed | fix: offer ids as titles |
| 11 | IPv6 address rotation beats the 3-holds cap | 6 | stock held | fix: hash the IPv6 /64, the whole IPv4 address |
| 12 | The address step logs names, phones and addresses to Workers Logs | 7 | privacy | fix: delete those logs |
| 13 | The owner page lists every new payment as "without an order", has no list of paid orders, and the owner cannot add stock | 9, 10 | owner blind | fix: the orphan check asks the store too; a list of paid orders of the last 30 days; an add-units form, owner only |
| 14 | A failed sweep reaches Sentry as "500" without its findings | 10 | owner blind | fix: the cron error carries the findings |
| 15 | The Stripe adapter's mapping and error kinds are unproven | 12 | evidence | fix: proof 17 on recorded Stripe shapes |
| 16 | The Pay gate, receipt ownership and stock-count writes are unproven | 12 | evidence | fix: proof 18 |
| 17 | Raw-statement proofs accept any error, so a typo in the statement would pass | 12 | evidence | fix: each names the rule's code |
| 18 | Claims the code does not meet: "a Pay reads tens of rows"; housekeeping rebuilds every lost order (it reaches back 30 days); card testing "stopped" (it is limited) | 13 | docs | fix the text; also state: one Stripe account per database, paid orders keep the buyer's details until the owner sets a retention period, Stripe caches an idempotent failure for 24 hours |
| 19 | No email to the buyer or the owner; no BLIK; new orders not in account history; account deletion's open-order check reads only old orders | 8, 9 | later steps | deferred, design.md §11 |
| 20 | One Turnstile pass lets a script try many cards on one payment | 6 | card testing | accepted: 3DS on every card and Stripe's Radar; a per-payment cap stays a later step |
| 21 | Not provisioned (schema, stock, Turnstile, secrets, Stripe's webhook endpoint is disabled today) and not deployed | 14 | not live | the owner: one approval for the production writes, then the deploy (README, "Set up once") |

## The address and shipping steps (2026-12-25)

Found on a production build in a real browser, with the live carrier and the live registry. Fixed in PR 349.

| # | Finding | Effect | Fix |
|---|---|---|---|
| 22 | The registry check refused 24 of 28 real addresses, and accepted the phone "abc" and an address in Germany | buyer cannot finish; order unshippable | the check is gone; one rule refuses only what is surely wrong, in the address step and at Pay |
| 23 | Two parcel lockers and an access point were offered, and an order cannot name the point | order unshippable | only services to the door are offered |
| 24 | A carrier outage and a refused login read "No shipping options are available." | buyer cannot finish | an outage is an error with a sentence and another try |
| 25 | Refusals of the shipping choice were thrown, and a production build replaces their text | buyer cannot finish | they are returned as sentences, and the list shows the new prices |
| 26 | Three units were quoted at the size of one, and one line of 27 kg as one box | money | one packing rule by unit, for the basket and the checkout |
| 27 | The basket's estimate said "Calculating..." for ever after an outage or for a buyer abroad, whose location went to a third party | buyer annoyed; privacy | it ends in a price or "Calculated at checkout"; no location lookup |
| 28 | The saved service name came from the browser | order wrong | it comes from the carrier's answer |
| 29 | The address form had no field names for a screen reader, and wrote the address to the browser console | access; privacy | labelled fields, faults beside them, no log |
| 30 | "Saved addresses for faster checkout" did nothing | buyer annoyed | a signed-in buyer's saved address is filled in |
| 31 | A press on the address form before the page's code had loaded put the whole address into the page's URL | privacy | React keeps the press and runs it once the code is there |
| 32 | Text typed before the page's code had loaded was wiped, and a press made then lost everything on a refusal | buyer annoyed | the inputs hold the text, not React's state |
| 33 | On a phone a refused shipping choice was explained above the screen, and some messages were never read out by a screen reader | buyer cannot finish; access | the page moves to the sentence; messages arrive in live regions |
| 34 | Grey and red text in the address book and the refusals was below the readable contrast of 4.5 | access | the shop's own text colours, no red tint |

How these were proven: the 46 new proof lines said NO on the old code, each for its own reason, and pass now. All 44 safeguards, broken one at a time in a scratch copy, were caught: 42 by a proof, 2 by the type checker. On a production build, 25 browser runs (160 checks, one full purchase) passed at phone and desktop size, with the live carrier, Stripe in test mode, and a local database.

Not covered: a real phone, a real screen reader, Stripe's webhook in the browser runs, and a parcel actually ordered from the carrier.

## How the fixes were proven
Each behavior fix landed with its proof bullet first (proofs.md), written by an executor that saw only proofs.md. Before the fixes, `npm run proof:checkout` gave 69 passes and 11 failures, exactly the new behaviors; after them, 85 + 3 passes, twice in a row. All 15 schema and store safeguards, broken one at a time in a scratch copy, still turn proofs red. The admin proof, failing since the move to Workers, passes again, twice with the same output.
Questions 1 and 8 stay below 9 because the pages ran for nobody yet: the agent may not run a dev server or a browser, so the owner's one live check is still to come.
