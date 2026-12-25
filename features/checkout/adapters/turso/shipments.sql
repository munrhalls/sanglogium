-- Run once, after schema.sql, on the same database. It only adds.

-- Shipments: the parcel the owner sent for a paid order. No row: not sent.
-- emailed: 1 once the email service took the buyer's email with this number.
create table shipments (
  order_id  text primary key references orders,
  tracking  text not null check (tracking <> ''),
  at        integer not null,
  emailed   integer not null default 0 check (emailed in (0, 1))
);

-- Only a paid order is sent, and never once all its money went back.
create trigger shipment_needs_money before insert on shipments
begin
  select raise(abort, 'order_not_paid') where not exists (select 1 from orders where id = new.order_id and state = 'paid');
  select raise(abort, 'money_returned') where (select coalesce(sum(amount_grosz), 0) from money where order_id = new.order_id) <= 0;
end;

-- An order's money, read for every order on the owner page.
create index money_of_order on money (order_id);
