# Sale checkout

This is the checkout for a one-country high-end audio shop. It is a competence proof. It does not follow the older `features/checkout` flow.

## Requirements

1. The shopper sees each cart line with its stock and price, then one total: goods, the VAT included in those goods, and one parcel per unit. That quote does not call the courier and does not hold stock. After a matched address, one courier call returns the shipping options. Pay asks the courier once more and uses that fresh price.
2. The shopper gives an email and an address. The address is accepted only when the address port matches it.
3. The shopper chooses one shipping option priced for those parcels.
4. The shopper pays the total just shown. Pay places a hold. The money is taken only when the order ships.
5. The shopper gets one result: confirmed, declined, or still confirming. Confirmed means the hold was accepted and the stock is committed.
6. If the goods will not ship, the hold is released and the stock comes back. A captured payment cannot be released here.

## Invariants

1. The charged total is the offer gross plus the freshly quoted shipping price. A different shown total creates no order. This survives a catalog price change and a shipping price change.
2. The order copies the title and the unit price. A later edit of the offer does not change the order.
3. Stock falls only in the same transaction as the confirming order, and only when `stock >= quantity`. Two buyers of the last unit produce one confirmation.
4. The same idempotency key and body return the same result and hold stock once. The same key with a different body is rejected.
5. A provider timeout leaves the order confirming and the stock held. It writes no ledger. Asking the provider again with the same key resolves it. A decline or a release returns the stock once. If Stripe has no payment for a hold that was never accepted, reconciliation releases that stock. A confirmed hold is kept until it is shipped, released, or Stripe says the hold is gone.
6. The ledger is written only when a payment becomes captured, for the order total, as equal debit and credit. A second ship does not write again.
7. A provider notice is the signed body, and it is read by the same decision as reconciliation. A capture notice carries the amount. A bad signature changes nothing. A signature for one body cannot apply a different body. The same notice applied twice changes nothing the second time.
8. A thrown email send leaves the committed order as it is.
9. Reconciliation reads Stripe's record for every payment. It repairs only a case the record makes certain: a lost hold answer, a capture that reached Stripe after we asked to ship, or a capture call Stripe never received. It retries that call with the same key. A capture Stripe has before we asked to ship is booked and kept as a finding, and the order is not marked shipped. An amount that differs, a ledger that does not balance, or a capture after the stock was released is stored as a finding and is not edited. Running it again does not add a second ledger pair. A replay of the same pay attempt follows the order, so a resolved hold does not stay "confirming".

## Constraints

$0 a month. Neon free Postgres: it sleeps after 5 minutes and wakes on the next query. Do not ping it to keep it warm. Supabase's free plan is the wrong host because a quiet week pauses it and a later capture does not wake it.

The load this must survive is about 25 orders in the worst hour and about 10 in the worst minute.

Sanity keeps the name, the description, and the images. It does not keep price or stock. The offer row is keyed by the Sanity document id. There is no user account and no stored cart.

## Records

One store, behind a port. The laws run that port. A Postgres driver is not connected, so there is no second unread schema.

The running store in the proofs is the memory store. It runs those same conditional transitions. A Postgres driver is not added here: the repo has none, and a new package needs an install. The commands take a store port, so the driver is the only missing piece.

## API

Payment moves are `pending → authorized | declined | unknown | voided`, `unknown → authorized | declined | voided`, `authorized → capturing | voided | declined`, `capturing → captured | declined | voided`. Captured, declined, and voided do not move again. A repair may mark `capturing` as captured when Stripe captured the amount we asked to ship. If Stripe captured before that, the payment is marked captured, the ledger is written, and the order stays unshipped. Order moves are `confirming → confirmed | declined | cancelled` and `confirmed → shipped | cancelled | declined`.

The server door exports `quoteCart`, `shippingOptions`, `placeOrder`, `continueAuthorization`, `shipOrder`, `releaseOrder`, `applyProviderEvent`, and `reconcile`. `reconcile` is the job. A timer calls it. There is no second worker. A route would call one of the shopper commands and set the status code. Routes are not mounted, because a route on the memory store would forget every order when the process exits.

Amounts are integers in grosz. The shelf price is gross. VAT included in a gross amount is `gross - floor(gross * 10000 / (10000 + vatBps))`. An order whose offers use two VAT rates is refused. Each unit is its own parcel.

## Proofs

`tests/sale/placeOrder.laws.ts` and `tests/sale/reconcile.laws.ts` pin the invariants above. Run:

`node --experimental-strip-types --import ./tools/alias-loader.mjs --test tests/sale/placeOrder.laws.ts tests/sale/reconcile.laws.ts`
