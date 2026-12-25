# Analytics
Scope: what the shop owner sees about sales and visitors at `/manager/analytics`, and how visits are counted. Sending orders, editing stock and payments with no order belong to the [admin area](../admin/README.md).

## The owner's questions
| Question | Shown as | What the answer is for |
|---|---|---|
| Did I sell today? | Today and yesterday: sales, orders, visitors | the daily look |
| More or less than before? | Sales, orders and visitors for 7, 30 or 90 days, beside the same number of days before | is the shop growing |
| What sells, and will I run out? | Best sellers, with units left | reorder |
| Where do buyers come from? | Each source with its visitors, orders and sales | where to spend on marketing |
| Where do people give up? | From visit to order | which step to fix |
| What do they look at and not buy? | Looked at, not bought, with baskets and units left | price, photos, restock |
| What do they want that I lack? | Searched for, not found | what to stock or rename |

## What each number means
- **Day**: a calendar day in Poland (Europe/Warsaw). 7, 30 and 90 days include today so far.
- **Sales**: totals of the orders paid in those days, shipping included, less the money that went back in those days (refunds, disputes), plus money that came back (a failed refund, a won dispute). Before Stripe's fees. Read from the checkout's own tables, never from visits.
- **Orders**: orders paid in those days, refunded ones included.
- **Visitor**: one device on one day. The same person on another day counts again; two people on one network with the same browser count as one.
- **From visit to order**: people, not clicks. Its last step is paid orders. Only days since counting began are used.
- **Source**: where the visitor's first page of the day was opened from: the link's `utm_source`, else the site that linked, else `direct` (typed in, or from an app or e-mail). `not known`: the first page was opened from inside the shop or its checkout, or no visit stands behind the order. The sources add up to all visitors, all orders and all sales. The eight busiest are named, and every one that brought an order; the rest is `everything else`.
- **Best sellers**: units and goods money, without shipping, refunds not taken off.
- **Looked at, not bought**: products opened in those days with no unit sold in them.

## How a visit is counted
1. The browser sends one small report to `POST /api/visits` when a page opens, a product is put in the basket, a search finds nothing, or a receipt is shown. The answer is always 204: counting never disturbs a shopper.
2. The server keeps one row per person, day and thing done (`adapters/turso/schema.sql`), so reloads and repeats change nothing.
3. A receipt copies the visitor's source of that day to the order (`order_sources`). No visitor code is stored with an order.

Not counted: bots, reports that make no sense, more than 60 a minute from one address (a whole IPv6 network is one address), a shop running on someone's own computer against the live database, and the browser that opened `/manager/analytics` (the owner's; it keeps a mark in its own storage).

## Privacy
- No cookie, and nothing stored on a shopper's device.
- The network address and browser name are never stored. The visitor code is a keyed hash of them and the day (`CHECKOUT_SECRET`), so it changes every day.
- Searches that look like an e-mail or a phone number are dropped.
- Visits older than 200 days are deleted when a new one arrives.
- What this does not promise: whoever holds the secret, an address and a browser name could work out a past code again, and on a quiet day an order can be matched to the only visitor who checked out.

## When something is down
- Visits unreadable (or the tables not created yet): sales still show, and the page says visitor numbers cannot be read.
- Product names unreadable: only "Looked at, not bought" is missing, and it says so.
- Sales unreadable: the page says so.

## Set up once
Run `features/analytics/adapters/turso/schema.sql` once on the database `DATABASE_URL` names (`turso db shell <database> < features/analytics/adapters/turso/schema.sql`). A second run fails on purpose. Until then nothing is counted and the shop works as before.

## Proofs
`npm run proof:analytics`. A real libSQL database in memory, orders written by the checkout's own store, made-up goods and people.
1. Do sales, orders, averages and refunds match what the checkout wrote, for each period and the one before, at both edges of a Polish day, in winter and in summer time?
2. Do sources add up to all visitors, all orders and all sales?
3. Do best sellers, looked-at and not-found lists show the right rows and units left?
4. Is a person one visitor a day, however many pages they open, and a new one the next day?
5. Does the first source of the day win?
6. Are bots, nonsense, floods and the shop on someone's own computer left out?
7. Is nothing personal stored, and does no order hold a visitor code?
8. Do sales stay on the page when visits or product names cannot be read?
9. Are visits older than 200 days gone after the next visit?
10. Do thirty visitors at the same moment all reach the database, none waiting for another?
