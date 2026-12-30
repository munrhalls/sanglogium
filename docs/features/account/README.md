# account

Next in this group: [profile](../profile/README.md)

**Under construction.**
- Done: account views (home, addresses, orders, order detail), settings sections (profile, email, password, sessions, notifications, deletion) and a JSON data export at /api/account/export.
- Orders come from two places: orders paid at checkout are found by the account's confirmed email (`ordersOf` in features/checkout), older ones by the account number in Sanity.
- A profile's document id has a dot (`userProfile.<account id>`): our Sanity dataset is public, and Sanity hides only documents with a dot in the id.
- What can go wrong, and the proof for each: [proof book](proof-book.md).
- Left: no open work is recorded in code comments or ADRs.
