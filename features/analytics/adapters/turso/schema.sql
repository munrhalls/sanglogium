-- Visits: one row per person, per day, per thing done. The visitor code changes every day; no address, no browser name, no cookie.
create table visits (
  did      text not null check (did in ('visit', 'product', 'basket', 'checkout', 'missed_search')),
  day      text not null, -- the shop's day, YYYY-MM-DD in Poland
  what     text not null, -- visit: where from; product: its slug; basket: product id; missed_search: the words; checkout: empty
  visitor  text not null,
  primary key (did, day, what, visitor)
) without rowid;

-- A person has one source a day: the first.
create unique index visits_one_source on visits (day, visitor) where did = 'visit';

-- Where a paid order's buyer came from. No visitor code here, so an order never leads to what its buyer looked at.
create table order_sources (
  order_id  text primary key,
  source    text not null
) without rowid;
