[Back: Admin](README.md)
# Admin proof book
Scope: who can open the admin area, what it shows of payments, orders and stock, what it changes, and that it cannot hurt the shop. Looks are outside it. What the database itself refuses is proved in [checkout proof 19](../checkout/proofs.md).

## The one command
`node --experimental-strip-types --import ./tools/alias-loader.mjs --import ./tests/admin/load.mjs tests/admin/admin.test.ts`
- It ends in `PASS` when every line answered the way its question says it must. `NO: N of M questions` means N lines did not, and each NO line says what happened instead. `proof broken` means the proof itself cannot be trusted, and nothing it printed counts. Exit codes 0, 1 and 2.
- It runs on every pull request and every push to main, twice, and fails if the two runs differ (GitHub check "Admin proof").
- It calls the shop's real code. Sign-in, the checkout's store, Stripe, Sanity and the email service are stand-ins on this machine that write down every call. Made-up people live at `.invalid` addresses, which cannot exist. Nothing leaves the machine.
- Add `entry`, `config`, `list` or `ci` at the end to run one group.

## Why a PASS can be trusted
- Before the shop is asked anything, the stand-ins must keep their own rules: Stripe lists newest first and 100 to a page, and Stripe and Sanity write down and refuse every write. If not, the run stops as broken.
- The two file checks (every admin page checks the owner first; no admin or owner-list file writes to the logs) are first shown bad samples and must call them NO.
- For anyone but the owner, only "page not found" counts as a refusal. A sign-in page, a redirect or a crash is a NO, because each tells a stranger the page exists.
- The stand-ins never decide right and wrong. Each line compares what the shop did with what the stand-ins wrote down.

## What the owner sets
- `OWNER_EMAILS`: the owner emails, separated by commas. It decides who may open `/manager`. If it is not set, nobody gets in.

## Scope decisions
Built, because a person must act or see it and no tool the owner already has shows it:
- **The owner check on admin pages.** The admin pages were public, and no tool guards the shop's own pages.
- **Paid payments with no order.** Money taken with no parcel to send; no other tool compares the two.
- **Orders to send, sending, undo and search.** The shop promises buyers an email with a tracking number, and only the shop knows its orders.
- **Counting the stock.** The checkout sells from its own database, which no other tool can edit safely.

Not built:
- **The performance baseline page:** removed. Nobody has to act on it, Vercel Speed Insights already shows real speed, and its data file was never produced.
- **Refunds and payment detail:** the Stripe dashboard does them safely, and money cannot be taken back once moved.
- **Errors and uptime:** Sentry and Vercel show them.
- **Customer account list:** no owner action needs it.

## 1. Who can open the admin area
Only the owner, and never by a hint, a sign-in page or a stale copy.

- **Can a signed-out visitor open the admin page?** `entry-signed-out`
  Cannot lie: We ask as nobody; the proof says NO unless the shop answers 'page not found' and asked Stripe and Sanity nothing.
- **Can a signed-in customer open the admin page?** `entry-customer`
  Cannot lie: We made a customer with every safety on except being on the owner list; the proof says NO unless the shop answers 'page not found'.
- **Can the owner open the admin page?** `entry-owner`
  Cannot lie: The same check that turns away the customer and the stranger must let this one account through, so a gate that refuses everyone fails too.
- **Can an account on the owner list open it without two-factor turned on?** `entry-no-2fa`
  Cannot lie: We made the owner's account with two-factor off and everything else right; only that one difference decides.
- **Can an account on the owner list open it before its email is confirmed?** `entry-unverified`
  Cannot lie: We made the owner's account with the email unconfirmed and everything else right; only that one difference decides.
- **Can the owner open it when the sign-in was more than an hour ago?** `entry-stale`
  Cannot lie: We set the sign-in 61 minutes back and 59 minutes back; the proof says NO unless only the 59 opens.
- **Can an account on the owner list open it after a Google sign-in, which skips the two-factor code?** `entry-google`
  Cannot lie: Better Auth asks for the code only on email sign-in (two-factor/index.mjs line 192); we gave the owner's account a Google sign-in and the proof says NO unless the shop refuses it.
- **Can an email that only looks like an owner email get in?** `entry-lookalike`
  Cannot lie: We tried the owner address with letters added before, after and inside the domain, and the real address in capitals with spaces; the proof says NO unless only the real one opens.
- **Can anyone get in when the owner list is empty or not set?** `entry-no-list`
  Cannot lie: We ask as the owner with the list unset, empty and only commas; the proof says NO unless all three are refused.
- **Does a session the owner signed out of keep opening the admin page from the 5-minute cookie copy?** `entry-revoked`
  Cannot lie: Our stand-in sign-in keeps a stale cookie copy the way Better Auth does; the proof says NO unless the shop asks for the fresh record and is refused.
- **Does every admin page check the owner on the server first, with no admin route, server action, browser-only page or address-bar input?** `entry-every-page`
  Cannot lie: The proof reads every file under app/(admin); it is first shown a page without the check and must call it NO.
- **Does every admin data reader refuse a stranger before it asks the store, Stripe or Sanity anything?** `entry-every-reader`
  Cannot lie: The proof calls every reader and change the admin area exports as a stranger and counts every call past the sign-in; one call is a NO.
- **Does every admin action refuse a stranger before it reads or changes anything?** `entry-every-action`
  Cannot lie: The proof calls every action file as nobody and as a customer and counts every call past the sign-in; then the owner makes the same call, which must get through, so a broken action cannot pass as a refusal.
- **Does the closed door say what is missing to an owner account only?** `entry-door-words`
  Cannot lie: Four strangers, among them a customer who lacks every safety and the owner's email unconfirmed, must get the plain refusal; the owner's account lacking one step at a time must get that step.
- **Can someone make up a sign-in cookie and pass as the owner?** `entry-forged`
  Cannot happen, because the owner check reads the session fresh from the sign-in database (entry-revoked) and a made-up cookie matches no session there.
- **Can a customer change their email to the owner's and get in?** `entry-email-change`
  Cannot happen, because Better Auth sends the change link to the new inbox, which is the owner's (update-user.mjs lines 426-470), and an unconfirmed email is refused anyway (entry-unverified).
- **Can the owner skip the two-factor code on a trusted device?** `entry-trusted-device`
  Out of scope, because that device passed two-factor within the last 30 days and holds Better Auth's signed trust cookie, so it counts as the second factor.
- **Can a non-owner use the shop's Sanity studio to see orders?** `entry-studio`
  Out of scope, because the studio lives at sanglogium.sanity.studio, signs in with Sanity's own accounts and reads data only with that person's Sanity rights; it is not the admin area.

## 2. Caches, logs and links
Private data stays where it is.

- **Can a shared cache keep an admin page and hand it to someone else?** `cache-admin`
  Cannot lie: The proof runs Next's own path matcher over the real next.config.ts rules, in Next's order, for every admin address; anything but private, no-store is a NO.
- **Does any admin or owner-list code write to the logs?** `leak-log`
  Cannot lie: The proof reads every admin and owner-list file for a log call; it is first shown one with a log call and must call it NO.
- **Can private data leak through an admin address?** `leak-url`
  Cannot happen, because admin pages read nothing from the address bar (entry-every-page).
- **Can an admin error message show private data to the browser?** `leak-error`
  Out of scope, because Next.js shows the browser only an error code in production, and the admin area writes no error text of its own.

## 3. Payments, orders and stock
The owner sees every payment that has no order and every order that needs a parcel, and a change does exactly what it says.

- **Does the admin list show exactly the paid payments that have no order, including ones past Stripe's first page?** `pay-list`
  Cannot lie: We planted one missing order among 150 payments, past the first 100, beside failed, cancelled and still-processing ones; the proof says NO unless the list shows that one and nothing else.
- **After the owner refunds a payment that had no order, does the admin list stop showing it?** `pay-list-refunded`
  Cannot lie: We gave one paid payment with no order a full refund in the stand-in Stripe, which keeps its status succeeded the way Stripe does; the proof says NO if the list still shows it.
- **Does the admin list carry a customer's name, email, address or phone?** `leak-list`
  Cannot lie: We planted made-up customer details in every stand-in payment; the proof searches the whole list for each of them.
- **Does the admin area ever ask Stripe or Sanity to change anything?** `write-admin`
  Cannot lie: Our stand-in Stripe and Sanity record every call; the proof lists any call that is not a read.
- **Can a refunded or disputed payment leave its order looking open?** `pay-refund-dispute`
  Cannot happen, because the store counts what went back and refuses to mark such an order as sent (checkout proof 19).
- **When Stripe's message about a payment got lost, does opening the page confirm its order, and still show the payment if that fails?** `pay-lost-message`
  Cannot lie: Four payments stand side by side: one waiting, one waiting that cannot be confirmed, one with a paid order and one whose order expired; the proof says NO unless exactly the two waiting ones were tried, one after another, the unconfirmed one shows as an order that waits, and the expired one as money with no order.
- **Does the query show each unresolved payment with its exact order state (mismatch with the expected total), newest first, and hide matching paid and legacy-ordered ones?** `pay-list-states`
  Cannot lie: Eight payments, one of each kind, go in; the proof says NO unless exactly the five unresolved ones come out, in order, each with its state, mode and expected total.
- **When Stripe does not answer, do the orders still show, with the payments said to be unchecked?** `pay-silent`
  Cannot lie: The stand-in Stripe rejects every call; the proof says NO unless the orders come back and the payments come back as not checked.
- **Can marking an order sent twice email its buyer twice?** `send-once`
  Cannot lie: The stand-in email service writes down every email; the proof counts them after two tries looks for the number and its tracking page, and reads that the order kept the first number and its buyer as emailed.
- **For every courier service the shop sells, does the email name the courier and link its page for the parcel?** `send-courier`
  Cannot lie: One order per service is sent, with the codes as AlleKurier gives them; an email without the courier's name or without a link that ends in the number is a NO.
- **Can an order be marked sent without a real parcel number?** `send-number`
  Cannot lie: Five wrong texts are tried; one accepted, or one mark in the store, is a NO.
- **Can a buyer's name or address put code into the shop's email?** `send-words`
  Cannot lie: The buyer's name and street are HTML tags; the proof says NO if one is live, and also if they are missing.
- **Is the owner told when the order is marked but the email to its buyer failed?** `send-no-email`
  Cannot lie: The stand-in email service once refuses, the way Resend does, and once does not answer; both times the answer must speak of the email, and the order must stay marked with its buyer kept as not emailed.
- **Does the owner find an order by its number, and by part of a name or email whatever the capitals and accents?** `find-order`
  Cannot lie: Two orders stand side by side; each search must find its one and not the other, and blank or unknown words must find none.
- **Can the owner save a count that is no whole number of units?** `stock-count`
  Cannot lie: Six wrong counts are tried and then a real one; only the real one may reach the store, as typed.

## 4. It stays that way
A change that breaks any line above is caught.

- **Does every change to the shop run all of these proofs automatically?** `auto-run`
  Cannot lie: The proof reads the GitHub workflow and says NO unless it runs this exact command on every pull request and every push to main.
This book matches the run's situation list item for item: 38 situations, 31 answered by a proof line (the proof prints exactly these 31) and 7 answered in words. A NO, a new situation or a changed question must change both.
