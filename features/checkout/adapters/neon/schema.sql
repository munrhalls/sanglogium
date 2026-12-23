-- Checkout schema: design.md §4 (tables) and §5 (the only write path).
-- Runs once on a fresh Postgres 16+. Functions are SECURITY DEFINER; the app's role may only EXECUTE them.

create table offers (
  id       text primary key,
  free     int  not null check (free >= 0),
  received int  not null
);

create table orders (
  id           uuid primary key default gen_random_uuid(),
  idem_key     uuid,
  request_hash text,
  state        text not null check (state in ('awaiting_payment', 'paid', 'expired')),
  hold_until   timestamptz not null,
  ip_hash      text,
  email        text,
  name         text,
  phone        text,
  ship_to      jsonb,
  ship_method  text not null,
  items_grosz  int not null check (items_grosz > 0),
  ship_grosz   int not null check (ship_grosz >= 0),
  total_grosz  int not null check (total_grosz = items_grosz + ship_grosz),
  stripe_pi    text unique,
  created_at   timestamptz not null,
  paid_at      timestamptz,
  expired_at   timestamptz,
  check (state = 'expired' or (email, name, phone, ship_to) is not null)
);

create unique index orders_live_idem on orders (idem_key) where state <> 'expired';

create table order_lines (
  order_id   uuid not null references orders,
  offer_id   text not null references offers,
  title      text not null,
  unit_grosz int  not null check (unit_grosz > 0),
  qty        int  not null check (qty between 1 and 5),
  primary key (order_id, offer_id)
);

create table money (
  id           bigint generated always as identity primary key,
  order_id     uuid not null references orders,
  kind         text not null check (kind in ('charge', 'refund', 'refund_failed', 'dispute')),
  amount_grosz int  not null,
  stripe_id    text not null,
  at           timestamptz not null,
  unique (stripe_id, kind)
);

do $$
begin
  if not exists (select from pg_roles where rolname = 'checkout_app') then
    create role checkout_app;
  end if;
end $$;

create or replace function reserve(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_now        timestamptz := to_timestamp((p->>'now')::bigint / 1000.0);
  v_key        uuid := (p->>'idem_key')::uuid;
  v_old        orders%rowtype;
  l            record;
  v_id         uuid;
  v_hold       timestamptz;
  v_items      int;
  v_ship       int := (p->>'ship_grosz')::int;
  v_total      int;
  v_reason     text;
  v_missing    text[];
  v_unknown    boolean;
  v_sold       boolean;
  v_held_until bigint;
  v_ended      jsonb;
  v_ret        jsonb;
begin
  -- 1. one buyer's requests run one after the other
  perform pg_advisory_xact_lock(hashtext(p->>'ip_hash'));

  -- 2. live order with this idem_key
  select * into v_old from orders where idem_key = v_key and state <> 'expired';
  if found then
    if v_old.request_hash <> p->>'request_hash' then
      return jsonb_build_object('ok', false, 'reason', 'key_reused');
    end if;
    if v_old.state = 'paid' then
      return jsonb_build_object('ok', false, 'reason', 'paid_already');
    end if;
    return jsonb_build_object('ok', true, 'order_id', v_old.id, 'total', v_old.total_grosz,
      'hold_until', (extract(epoch from v_old.hold_until) * 1000)::bigint);
  end if;

  begin
    -- 3. replaced order: expire it first, its units pass on
    if p->>'replaces' is not null then
      perform mark_expired((p->>'replaces')::uuid, v_now);
    end if;

    -- 4. open holds on this IP
    if (select count(*) from orders
         where ip_hash = p->>'ip_hash' and state = 'awaiting_payment' and hold_until > v_now) >= 3 then
      v_reason := 'too_many_holds';
      raise exception 'refused' using errcode = 'P0001';
    end if;

    -- 5. units in all, then the lines in offer-id order
    if (select coalesce(sum(x.qty), 0)
          from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)) > 5 then
      v_reason := 'too_many_units';
      raise exception 'refused' using errcode = 'P0001';
    end if;

    for l in
      select x.offer_id, x.qty
        from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)
       order by x.offer_id
    loop
      update offers set free = free - l.qty where id = l.offer_id and free >= l.qty;
      if not found then
        v_reason := 'line_missed';
      end if;
    end loop;
    if v_reason = 'line_missed' then
      raise exception 'refused' using errcode = 'P0001';
    end if;

    -- 6. total must be the one the buyer saw
    select coalesce(sum(x.unit_grosz * x.qty), 0)::int into v_items
      from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int);
    v_total := v_items + v_ship;
    if v_total <> (p->>'expected_total')::int then
      v_reason := 'total_changed';
      raise exception 'refused' using errcode = 'P0001';
    end if;

    -- 7. the order and its lines
    insert into orders (id, idem_key, request_hash, state, hold_until, ip_hash, email, name, phone,
                        ship_to, ship_method, items_grosz, ship_grosz, total_grosz, created_at)
    values (gen_random_uuid(), v_key, p->>'request_hash', 'awaiting_payment', v_now + interval '15 minutes',
            p->>'ip_hash', p->>'email', p->>'name', p->>'phone', p->'ship_to', p->>'ship_method',
            v_items, v_ship, v_total, v_now)
    returning id, hold_until into v_id, v_hold;

    insert into order_lines (order_id, offer_id, title, unit_grosz, qty)
      select v_id, x.offer_id, x.title, x.unit_grosz, x.qty
        from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int);

    v_ret := jsonb_build_object('ok', true, 'order_id', v_id, 'total', v_total,
      'hold_until', (extract(epoch from v_hold) * 1000)::bigint);

  exception when sqlstate 'P0001' then
    -- everything above is undone; judge against the state before this call
    if v_reason = 'line_missed' then
      v_unknown := exists (
        select 1 from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)
         where not exists (select 1 from offers o where o.id = x.offer_id));
      v_sold := exists (
        select 1 from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)
          join offers o on o.id = x.offer_id
         where o.free + (select coalesce(sum(ol.qty), 0) from order_lines ol join orders od on od.id = ol.order_id
                          where od.state = 'awaiting_payment' and ol.offer_id = x.offer_id) < x.qty);
      v_missing := array(
        select x.offer_id
          from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)
          join offers o on o.id = x.offer_id
         where o.free < x.qty);

      if v_unknown then
        v_ret := jsonb_build_object('ok', false, 'reason', 'unknown_offer');
      elsif v_sold then
        v_ret := jsonb_build_object('ok', false, 'reason', 'sold');
      else
        select (extract(epoch from max(od.hold_until)) * 1000)::bigint into v_held_until
          from orders od join order_lines ol on ol.order_id = od.id
         where od.state = 'awaiting_payment' and od.hold_until > v_now and ol.offer_id = any(v_missing);

        select coalesce(jsonb_agg(e.id order by e.hold_until, e.id), '[]'::jsonb) into v_ended
          from (select distinct od.id, od.hold_until
                  from orders od join order_lines ol on ol.order_id = od.id
                 where od.state = 'awaiting_payment' and od.hold_until <= v_now
                   and ol.offer_id = any(v_missing)) e;

        v_ret := jsonb_build_object('ok', false, 'reason', 'held',
          'held_until', v_held_until, 'ended', v_ended);
      end if;
    elsif v_reason = 'total_changed' then
      v_ret := jsonb_build_object('ok', false, 'reason', 'total_changed', 'total', v_total);
    else
      v_ret := jsonb_build_object('ok', false, 'reason', v_reason);
    end if;
  end;

  return v_ret;
end $$;

create or replace function attach_pi(p_order uuid, p_pi text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
begin
  update orders set stripe_pi = p_pi
   where id = p_order and state = 'awaiting_payment' and (stripe_pi is null or stripe_pi = p_pi);
  return found;
end $$;

create or replace function mark_paid(p_order uuid, p_charge text, p_amount int, p_at timestamptz) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_state text;
  v_total int;
begin
  select state, total_grosz into v_state, v_total from orders where id = p_order for update;
  if not found then
    raise exception 'unknown order %', p_order;
  end if;
  if v_state = 'expired' then
    raise exception 'order % is expired', p_order;
  end if;
  if p_amount <> v_total then
    raise exception 'amount % is not the total %', p_amount, v_total;
  end if;
  if v_state = 'paid' then
    return 'already';
  end if;
  update orders set state = 'paid', paid_at = p_at, ip_hash = null where id = p_order;
  insert into money (order_id, kind, amount_grosz, stripe_id, at)
    values (p_order, 'charge', p_amount, p_charge, p_at);
  return 'paid';
end $$;

create or replace function mark_expired(p_order uuid, p_at timestamptz) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  r record;
begin
  update orders
     set state = 'expired', expired_at = p_at,
         email = null, name = null, phone = null, ship_to = null, ip_hash = null
   where id = p_order and state = 'awaiting_payment';
  if not found then
    return false;
  end if;
  for r in select ol.offer_id, ol.qty from order_lines ol where ol.order_id = p_order order by ol.offer_id loop
    update offers set free = free + r.qty where id = r.offer_id;
  end loop;
  return true;
end $$;

create or replace function record_money(p_order uuid, p_kind text, p_amount int, p_stripe_id text, p_at timestamptz) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  n int;
begin
  insert into money (order_id, kind, amount_grosz, stripe_id, at)
    values (p_order, p_kind, p_amount, p_stripe_id, p_at)
    on conflict (stripe_id, kind) do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function rebuild_paid(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_now     timestamptz := to_timestamp((p->>'now')::bigint / 1000.0);
  v_created timestamptz := to_timestamp((p->>'created')::bigint / 1000.0);
  v_id      uuid := (p->>'order_id')::uuid;
  v_amount  int := (p->>'amount')::int;
  v_ship    int := (p->>'ship_grosz')::int;
  v_items   int;
  v_free    int;
  v_take    int;
  r         record;
  v_short   jsonb := '[]'::jsonb;
begin
  select coalesce(sum(x.unit_grosz * x.qty), 0)::int into v_items
    from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int);
  if v_amount <> v_items + v_ship then
    raise exception 'amount % is not items % plus shipping %', v_amount, v_items, v_ship;
  end if;

  insert into orders (id, idem_key, request_hash, state, hold_until, ip_hash, email, name, phone, ship_to,
                      ship_method, items_grosz, ship_grosz, total_grosz, stripe_pi, created_at, paid_at)
  values (v_id, null, null, 'paid', v_created, null, p->>'email', p->>'name', p->>'phone', p->'ship_to',
          p->>'ship_method', v_items, v_ship, v_amount, p->>'stripe_pi', v_created, v_now);

  insert into order_lines (order_id, offer_id, title, unit_grosz, qty)
    select v_id, x.offer_id, x.title, x.unit_grosz, x.qty
      from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int);

  insert into money (order_id, kind, amount_grosz, stripe_id, at)
    values (v_id, 'charge', v_amount, p->>'charge_id', v_now);

  for r in
    select x.offer_id, x.qty
      from jsonb_to_recordset(p->'lines') as x(offer_id text, qty int, title text, unit_grosz int)
     order by x.offer_id
  loop
    insert into offers (id, free, received) values (r.offer_id, 0, 0) on conflict (id) do nothing;
    select o.free into v_free from offers o where o.id = r.offer_id for update;
    v_take := least(r.qty, v_free);
    update offers set free = free - v_take, received = received + (r.qty - v_take) where id = r.offer_id;
    if r.qty - v_take > 0 then
      v_short := v_short || jsonb_build_object('offer_id', r.offer_id, 'units', r.qty - v_take);
    end if;
  end loop;

  return jsonb_build_object('short', v_short);
end $$;

create or replace function add_units(p_offer text, p_n int) returns int
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_free int;
begin
  insert into offers (id, free, received) values (p_offer, 0, 0) on conflict (id) do nothing;
  update offers set free = free + p_n, received = received + p_n
   where id = p_offer
   returning free into v_free;
  return v_free;
end $$;

create or replace function stock() returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object('offer_id', o.id, 'unsold', o.free + coalesce(h.held, 0))
                              order by o.id), '[]'::jsonb)
      from offers o
      left join (select ol.offer_id, sum(ol.qty) as held
                   from order_lines ol join orders od on od.id = ol.order_id
                  where od.state = 'awaiting_payment'
                  group by ol.offer_id) h on h.offer_id = o.id
  );
end $$;

create or replace function order_view(p_order uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'id', o.id, 'state', o.state, 'idem_key', o.idem_key, 'stripe_pi', o.stripe_pi,
           'total_grosz', o.total_grosz,
           'hold_until', (extract(epoch from o.hold_until) * 1000)::bigint,
           'lines', (select coalesce(jsonb_agg(jsonb_build_object('offer_id', l.offer_id, 'qty', l.qty,
                                                                  'unit_grosz', l.unit_grosz, 'title', l.title)
                                               order by l.offer_id), '[]'::jsonb)
                       from order_lines l where l.order_id = o.id))
    into v
    from orders o
   where o.id = p_order;
  return v;
end $$;

create or replace function order_by_pi(p_pi text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'id', o.id, 'state', o.state, 'idem_key', o.idem_key, 'stripe_pi', o.stripe_pi,
           'total_grosz', o.total_grosz,
           'hold_until', (extract(epoch from o.hold_until) * 1000)::bigint,
           'lines', (select coalesce(jsonb_agg(jsonb_build_object('offer_id', l.offer_id, 'qty', l.qty,
                                                                  'unit_grosz', l.unit_grosz, 'title', l.title)
                                               order by l.offer_id), '[]'::jsonb)
                       from order_lines l where l.order_id = o.id))
    into v
    from orders o
   where o.stripe_pi = p_pi;
  return v;
end $$;

create or replace function ended_holds(p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
begin
  return (
    select coalesce(jsonb_agg(o.id order by o.hold_until, o.id), '[]'::jsonb)
      from orders o
     where o.state = 'awaiting_payment' and o.hold_until <= p_now
  );
end $$;

create or replace function checks() returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
begin
  return (
    select coalesce(jsonb_agg(c.line order by c.grp, c.key), '[]'::jsonb)
      from (
        select 1 as grp, o.id::text as key, 'charge ' || o.id::text as line
          from orders o
         where o.state = 'paid'
           and (select count(*) from money m
                 where m.order_id = o.id and m.kind = 'charge' and m.amount_grosz = o.total_grosz) <> 1
        union all
        select 2 as grp, s.offer_id as key, 'stock ' || s.offer_id as line
          from (select o.id as offer_id, o.received,
                       o.free + coalesce(h.held, 0) + coalesce(sd.sold, 0) as accounted
                  from offers o
                  left join (select ol.offer_id, sum(ol.qty) as held
                               from order_lines ol join orders od on od.id = ol.order_id
                              where od.state = 'awaiting_payment' group by ol.offer_id) h on h.offer_id = o.id
                  left join (select ol.offer_id, sum(ol.qty) as sold
                               from order_lines ol join orders od on od.id = ol.order_id
                              where od.state = 'paid' group by ol.offer_id) sd on sd.offer_id = o.id) s
         where s.received <> s.accounted
      ) c
  );
end $$;

revoke all on function reserve(jsonb) from public;
grant execute on function reserve(jsonb) to checkout_app;

revoke all on function attach_pi(uuid, text) from public;
grant execute on function attach_pi(uuid, text) to checkout_app;

revoke all on function mark_paid(uuid, text, int, timestamptz) from public;
grant execute on function mark_paid(uuid, text, int, timestamptz) to checkout_app;

revoke all on function mark_expired(uuid, timestamptz) from public;
grant execute on function mark_expired(uuid, timestamptz) to checkout_app;

revoke all on function record_money(uuid, text, int, text, timestamptz) from public;
grant execute on function record_money(uuid, text, int, text, timestamptz) to checkout_app;

revoke all on function rebuild_paid(jsonb) from public;
grant execute on function rebuild_paid(jsonb) to checkout_app;

revoke all on function add_units(text, int) from public;
grant execute on function add_units(text, int) to checkout_app;

revoke all on function stock() from public;
grant execute on function stock() to checkout_app;

revoke all on function order_view(uuid) from public;
grant execute on function order_view(uuid) to checkout_app;

revoke all on function order_by_pi(text) from public;
grant execute on function order_by_pi(text) to checkout_app;

revoke all on function ended_holds(timestamptz) from public;
grant execute on function ended_holds(timestamptz) to checkout_app;

revoke all on function checks() from public;
grant execute on function checks() to checkout_app;
