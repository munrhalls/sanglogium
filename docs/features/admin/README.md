# Admin area
The owner's panel under `/manager`. `requireOwner` in `features/admin/server.ts` decides who the owner is; anyone else sees "page not found" and gets no data. (The answer's code still names the admin files, so this hides the panel from visitors, not from someone who reads the source.) Every claim here is proved in the [proof book](proof-book.md).

## Who is the owner
A signed-in account is the owner only when all of these hold (`core/rules/doorFault.ts`):
- its email, trimmed and lower-cased, equals an entry of `OWNER_EMAILS` (comma-separated; each entry trimmed and lower-cased; empty entries dropped; `platform/utils/ownerList.ts`). Exact equality only; an empty email never matches;
- `emailVerified` is true and `twoFactorEnabled` is true;
- every linked sign-in method is `"credential"` and there is at least one (Better Auth asks for the two-factor code only on email sign-in, so an account that can sign in with Google is refused);
- the sign-in was at most 60 minutes ago (`now - signedInAt <= 3_600_000`).

The facts come from `getSignInFacts` (`features/auth/server.ts`), which reads the sign-in database itself, never Better Auth's 5-minute cookie copy. If `OWNER_EMAILS` is unset or empty, nobody is the owner.

An account on the list with a confirmed email that lacks one of the other steps is told which one, with a link or button to do it (`app/(admin)/not-found.tsx`). Everyone else sees only "page not found".

## Configuration
- `OWNER_EMAILS`: comma-separated emails of the shop owner(s). They may open `/manager`.
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`: the email to a buyer whose parcel was sent goes out through them. Without a key the live shop sends nothing, and the panel says so.
- The database needs `shipments.sql` ([checkout README](../checkout/README.md), "Set up once").

## Pages
![The orders page: the search, then the orders to send](orders.png)
![The stock page: products with the fewest for sale first, each with a field for the counted units](stock.png)

![The analytics page: visitors, sales and where they came from](analytics.png)

The pictures show the public demo, `/demo/manager`, with made-up buyers. The live panel opens for its owner only.

- `/manager`, orders. To send: every paid order without a parcel, the longest waiting first, however old. An unsent order whose money all went back stands apart, marked "do not send", for 30 days from then. Sent: the last 30 days. The owner gives a parcel's number; the order is marked first, then its buyer gets one email with the number and the courier's page. The parcel keeps whether the email service took that email; until it did, the order's card says the buyer may not have the number. Undo takes the mark back. The search reads every paid order; it is a server action, so buyers' details never enter an address.
- The same page first compares Stripe's paid payments of the last 30 days with the orders. A payment whose order still waits, because Stripe's message got lost, is confirmed on the spot; if that fails, it is shown as not confirmed yet, not to be refunded. One with no order at all is shown, to be refunded. (After a lost database, refund nothing from that list: the nightly check rebuilds the orders of the last 30 days from Stripe.) If Stripe does not answer within 5 seconds the orders show without this check, and the page says so.
- `/manager/stock`, units. On the shelf = free + reserved; reserved = held by an open checkout, or sold and not sent yet. The owner saves what they counted. A row keeps the numbers the page was opened with until that product is saved, and the save is refused when the shelf changed since, or when the count is below the reserved units (saving the reserved number stops the sale; a checkout left unpaid gives its units back within a day, so that product is counted again the next day). A refund does not put units back on sale; a count does. An order in a dispute reserves nothing, yet may be to send again, so its card asks the owner to leave its units out of the count until the bank decides.
- `/manager/analytics`, sales and visitors: see [analytics](../analytics/README.md).
- Refunds and payment details stay in Stripe, linked from every order. Products, prices and texts stay in Sanity's studio, linked in the menu.
- `next.config.ts` serves every `/manager` path as `private, no-store`.

## Proof
`node --experimental-strip-types --import ./tools/alias-loader.mjs --import ./tests/admin/load.mjs tests/admin/admin.test.ts`. See the [proof book](proof-book.md). GitHub runs it twice on every change (`.github/workflows/admin-proof.yml`). What the database itself refuses is proved in [checkout proof 19](../checkout/proofs.md).
