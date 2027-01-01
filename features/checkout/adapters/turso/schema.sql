-- Offers: free units anyone can hold now, and units the owner has received (net).
create table offers (
  id        text primary key,
  free      integer not null check (free >= 0 and typeof(free) = 'integer'),
  received  integer not null
);

-- Orders: one row per checkout, from hold to paid or expired; amounts in grosz.
create table orders (
  id            text primary key,
  idem_key      text,
  request_hash  text,
  state         text not null check (state in ('awaiting_payment', 'paid', 'expired')),
  hold_until    integer not null,
  ip_hash       text,
  email         text,
  name          text,
  phone         text,
  ship_to       text,
  ship_method   text not null,
  items_grosz   integer not null check (items_grosz > 0),
  ship_grosz    integer not null check (ship_grosz >= 0),
  total_grosz   integer not null check (total_grosz = items_grosz + ship_grosz),
  stripe_pi     text unique,
  created_at    integer not null,
  paid_at       integer,
  expired_at    integer,
  check (state = 'expired' or (email is not null and name is not null and phone is not null and ship_to is not null))
);

-- Order lines: the units an order holds or sold, one row per offer per order.
create table order_lines (
  order_id    text not null references orders,
  offer_id    text not null references offers,
  title       text not null,
  unit_grosz  integer not null check (unit_grosz > 0),
  qty         integer not null check (qty between 1 and 5),
  primary key (order_id, offer_id)
);

-- Money: one row per money movement at Stripe; amount + in, - out.
create table money (
  id            integer primary key,
  order_id      text not null references orders,
  kind          text not null check (kind in ('charge', 'refund', 'refund_failed', 'dispute')),
  amount_grosz  integer not null,
  stripe_id     text not null,
  at            integer not null,
  unique (stripe_id, kind)
);

-- One live order per idempotency key; an expired order frees its key.
create unique index orders_live_idem on orders (idem_key) where state <> 'expired';

-- Open holds per IP hash, so the hold cap reads only open holds.
create index orders_open_ip on orders (ip_hash) where ip_hash is not null;

-- Lookup of the orders that hold or sold a given offer.
create index order_lines_offer on order_lines (offer_id);

-- A line for an unknown offer is refused.
create trigger line_needs_offer before insert on order_lines
begin
  select raise(abort, 'unknown_offer') where not exists (select 1 from offers where id = new.offer_id);
end;

-- A line takes its units from free when it is written; the free CHECK refuses an oversell.
create trigger line_takes_units after insert on order_lines
begin
  update offers set free = free - new.qty where id = new.offer_id;
end;

-- Order lines are never changed.
create trigger lines_never_change before update on order_lines
begin
  select raise(abort, 'lines_are_final');
end;

-- Order lines are never deleted.
create trigger lines_never_deleted before delete on order_lines
begin
  select raise(abort, 'lines_are_final');
end;

-- A state only moves out of awaiting_payment; never back, never out of paid or expired.
create trigger state_moves_forward before update of state on orders
when old.state <> new.state
begin
  select raise(abort, 'state_is_final') where old.state <> 'awaiting_payment';
end;

-- An order's units return to free exactly when it moves from awaiting_payment to expired.
create trigger expiry_returns_units after update of state on orders
when old.state = 'awaiting_payment' and new.state = 'expired'
begin
  update offers set free = free + (select l.qty from order_lines l where l.order_id = new.id and l.offer_id = offers.id)
  where id in (select offer_id from order_lines where order_id = new.id);
end;

-- An order's amounts and its PaymentIntent never change once set.
create trigger order_terms_final before update on orders
when new.id <> old.id or new.items_grosz <> old.items_grosz or new.ship_grosz <> old.ship_grosz or new.total_grosz <> old.total_grosz
  or (old.stripe_pi is not null and new.stripe_pi is not old.stripe_pi)
begin
  select raise(abort, 'order_terms_final');
end;

-- At most 3 open holds (awaiting_payment, hold not ended) per IP hash.
create trigger holds_cap before insert on orders
when new.state = 'awaiting_payment'
begin
  select raise(abort, 'too_many_holds') where (select count(*) from orders where ip_hash = new.ip_hash and state = 'awaiting_payment' and hold_until > new.created_at) >= 3;
end;

-- Every money row needs its order; a charge row needs that order paid and equal to its total.
create trigger money_rules before insert on money
begin
  select raise(abort, 'unknown_order') where not exists (select 1 from orders where id = new.order_id);
  select raise(abort, 'charge_needs_paid_order') where new.kind = 'charge' and (select state from orders where id = new.order_id) <> 'paid';
  select raise(abort, 'charge_is_not_total') where new.kind = 'charge' and new.amount_grosz <> (select total_grosz from orders where id = new.order_id);
end;

-- Ledger rows are never changed.
create trigger money_never_changes before update on money
begin
  select raise(abort, 'ledger_is_final');
end;

-- Ledger rows are never deleted.
create trigger money_never_deleted before delete on money
begin
  select raise(abort, 'ledger_is_final');
end;

-- Orders are never deleted.
create trigger orders_never_deleted before delete on orders
begin
  select raise(abort, 'orders_are_final');
end;
