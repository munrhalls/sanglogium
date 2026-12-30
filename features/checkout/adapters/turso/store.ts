import type { Db, Statement, Store } from "@/features/checkout/core/ports";
import { MAX_UNITS_PER_ORDER } from "@/features/checkout/core/definitions/orderLimits";
import type {
  BuyerOrder,
  OrderView,
  PaidOrder,
  RebuildInput,
  ReserveInput,
  ReserveResult,
} from "@/features/checkout/core/types/order";

type Row = Record<string, unknown>;

const HOLD_MS = 15 * 60 * 1000;

function itemsOf(lines: { unitGrosz: number; qty: number }[]): number {
  return lines.reduce((sum, l) => sum + l.unitGrosz * l.qty, 0);
}

async function liveOrder(db: Db, idemKey: string): Promise<Row | undefined> {
  const { rows } = await db.execute({
    sql: "select id, state, request_hash, total_grosz, hold_until from orders where idem_key = ? and state <> 'expired'",
    args: [idemKey],
  });
  return rows[0];
}

function answerLive(row: Row, requestHash: string): ReserveResult {
  if (String(row.request_hash) !== requestHash) return { ok: false, reason: "key_reused" };
  if (row.state === "paid") return { ok: false, reason: "paid_already" };
  return {
    ok: true,
    orderId: String(row.id),
    total: Number(row.total_grosz),
    holdUntil: Number(row.hold_until),
  };
}

// Runs after a failed reserve batch. Reads, in the batch's order, why it broke; rethrows if no reason applies.
async function whyRefused(db: Db, r: ReserveInput, error: unknown): Promise<ReserveResult> {
  const live = await liveOrder(db, r.idemKey);
  if (live) return answerLive(live, r.requestHash);

  const holdCount = await db.execute({
    sql: "select count(*) as n from orders where ip_hash = ? and state = 'awaiting_payment' and hold_until > ? and id <> ?",
    args: [r.ipHash, r.now, r.replaces?.orderId ?? ""],
  });
  if (Number(holdCount.rows[0].n) >= 3) return { ok: false, reason: "too_many_holds" };

  const lines: { offerId: string; qty: number; free: number; held: number }[] = [];
  let unknown = false;
  for (const l of r.lines) {
    const offer = await db.execute({
      sql: "select free from offers where id = ?",
      args: [l.offerId],
    });
    if (offer.rows.length === 0) {
      unknown = true;
      continue;
    }
    const taken = await db.execute({
      sql: "select coalesce(sum(l.qty), 0) as held from order_lines l join orders o on o.id = l.order_id where l.offer_id = ? and o.state = 'awaiting_payment'",
      args: [l.offerId],
    });
    lines.push({
      offerId: l.offerId,
      qty: l.qty,
      free: Number(offer.rows[0].free),
      held: Number(taken.rows[0].held),
    });
  }
  if (unknown) return { ok: false, reason: "unknown_offer" };
  if (lines.some((l) => l.free + l.held < l.qty)) return { ok: false, reason: "sold" };

  const missing = lines.filter((l) => l.free < l.qty);
  if (missing.length === 0) throw error;

  const holdRows = await db.execute({
    sql: `select distinct o.id, o.hold_until from orders o join order_lines l on l.order_id = o.id where o.state = 'awaiting_payment' and l.offer_id in (${missing.map(() => "?").join(", ")}) order by o.hold_until, o.id`,
    args: missing.map((l) => l.offerId),
  });
  const holds = holdRows.rows.map((row) => ({
    id: String(row.id),
    until: Number(row.hold_until),
  }));
  const heldUntil = holds.reduce((max, h) => Math.max(max, h.until), 0);
  const ended = holds.filter((h) => h.until <= r.now).map((h) => h.id);
  return { ok: false, reason: "held", heldUntil, ended };
}

async function viewOf(db: Db, sql: string, arg: string): Promise<OrderView | null> {
  const { rows } = await db.execute({ sql, args: [arg] });
  const row = rows[0];
  if (!row) return null;
  const id = String(row.id);
  const lines = await db.execute({
    sql: "select offer_id, qty, unit_grosz, title from order_lines where order_id = ? order by offer_id",
    args: [id],
  });
  return {
    id,
    state: row.state as OrderView["state"],
    idemKey: row.idem_key === null ? null : String(row.idem_key),
    stripePi: row.stripe_pi === null ? null : String(row.stripe_pi),
    totalGrosz: Number(row.total_grosz),
    holdUntil: Number(row.hold_until),
    lines: lines.rows.map((l) => ({
      offerId: String(l.offer_id),
      qty: Number(l.qty),
      title: String(l.title),
      unitGrosz: Number(l.unit_grosz),
    })),
  };
}

// Still to send: paid, no parcel yet, and not all of its money went back.
const TO_SEND = `o.state = 'paid'
  and not exists (select 1 from shipments s where s.order_id = o.id)
  and (select sum(m.amount_grosz) from money m where m.order_id = o.id) > 0`;

// Units on the shelf that are spoken for: held by an open checkout, or sold and still to send.
const RESERVED = `coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id
  where l.offer_id = offers.id and (o.state = 'awaiting_payment' or (${TO_SEND}))), 0)`;

const wentBack = (kinds: string) =>
  `(select coalesce(-sum(m.amount_grosz), 0) from money m where m.order_id = o.id and m.kind in (${kinds}))`;

const marks = (values: unknown[]) => values.map(() => "?").join(", ");

const BUYER_COLUMNS = "o.id, o.paid_at, o.total_grosz, o.email, o.name, o.phone, o.ship_to, o.ship_method, l.offer_id, l.qty, l.title, l.unit_grosz";

const buyerOrder = (row: Row): BuyerOrder => ({
  id: String(row.id),
  paidAt: Number(row.paid_at),
  totalGrosz: Number(row.total_grosz),
  email: String(row.email),
  name: String(row.name),
  phone: String(row.phone),
  shipTo: JSON.parse(String(row.ship_to)),
  shipMethod: String(row.ship_method),
  lines: [],
});

// One row per order line in, one order out, in the rows' order.
function withLines<T extends BuyerOrder>(rows: Row[], orderOf: (row: Row) => T): T[] {
  const orders = new Map<string, T>();
  for (const row of rows) {
    const id = String(row.id);
    const order = orders.get(id) ?? orderOf(row);
    order.lines.push({
      offerId: String(row.offer_id),
      qty: Number(row.qty),
      title: String(row.title),
      unitGrosz: Number(row.unit_grosz),
    });
    orders.set(id, order);
  }
  return [...orders.values()];
}

// Paid orders with all the owner page shows, newest first. where: SQL over orders o and their parcel p.
async function readPaid(db: Db, where: string, args: (string | number)[]): Promise<PaidOrder[]> {
  const { rows } = await db.execute({
    sql: `select ${BUYER_COLUMNS}, o.stripe_pi,
        ${wentBack("'refund', 'refund_failed'")} as refunded, ${wentBack("'dispute'")} as disputed,
        p.tracking, p.at as sent_at, p.emailed
      from orders o join order_lines l on l.order_id = o.id left join shipments p on p.order_id = o.id
      where o.state = 'paid' and (${where})
      order by o.paid_at desc, o.id, l.offer_id`,
    args,
  });
  return withLines(rows, (row) => ({
    ...buyerOrder(row),
    paymentId: row.stripe_pi === null ? null : String(row.stripe_pi),
    refundedGrosz: Number(row.refunded),
    disputedGrosz: Number(row.disputed),
    sent: row.tracking === null ? null : { tracking: String(row.tracking), at: Number(row.sent_at), emailed: Number(row.emailed) === 1 },
  }));
}

export function createStore(db: Db): Store {
  return {
    async reserve(r) {
      const live = await liveOrder(db, r.idemKey);
      if (live) return answerLive(live, r.requestHash);

      const units = r.lines.reduce((sum, l) => sum + l.qty, 0);
      if (units > MAX_UNITS_PER_ORDER) return { ok: false, reason: "too_many_units" };

      const total = itemsOf(r.lines) + r.shipGrosz;
      if (total !== r.expectedTotal) return { ok: false, reason: "total_changed", total };

      const orderId = crypto.randomUUID();
      const holdUntil = r.now + HOLD_MS;
      const statements: Statement[] = [];
      if (r.replaces) {
        statements.push({
          sql: "update orders set state = 'expired', expired_at = ?, email = null, name = null, phone = null, ship_to = null, ip_hash = null where id = ? and state = 'awaiting_payment' and stripe_pi is ?",
          args: [r.now, r.replaces.orderId, r.replaces.pi],
        });
      }
      statements.push({
        sql: "insert into orders (id, idem_key, request_hash, state, hold_until, ip_hash, email, name, phone, ship_to, ship_method, items_grosz, ship_grosz, total_grosz, created_at) values (?, ?, ?, 'awaiting_payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [
          orderId,
          r.idemKey,
          r.requestHash,
          holdUntil,
          r.ipHash,
          r.email,
          r.name,
          r.phone,
          JSON.stringify(r.shipTo),
          r.shipMethod,
          itemsOf(r.lines),
          r.shipGrosz,
          total,
          r.now,
        ],
      });
      for (const l of r.lines) {
        statements.push({
          sql: "insert into order_lines (order_id, offer_id, title, unit_grosz, qty) values (?, ?, ?, ?, ?)",
          args: [orderId, l.offerId, l.title, l.unitGrosz, l.qty],
        });
      }

      try {
        await db.batch(statements, "write");
      } catch (error) {
        return whyRefused(db, r, error);
      }
      return { ok: true, orderId, total, holdUntil };
    },

    async attachPi(orderId, pi) {
      const res = await db.execute({
        sql: "update orders set stripe_pi = ? where id = ? and state = 'awaiting_payment' and (stripe_pi is null or stripe_pi = ?)",
        args: [pi, orderId, pi],
      });
      return res.rowsAffected === 1;
    },

    async markPaid(orderId, chargeId, amount, at) {
      const [moved, , charges] = await db.batch(
        [
          {
            sql: "update orders set state = 'paid', paid_at = ?, ip_hash = null where id = ? and state = 'awaiting_payment'",
            args: [at, orderId],
          },
          {
            sql: "insert into money (order_id, kind, amount_grosz, stripe_id, at) select ?, 'charge', ?, ?, ? where not exists (select 1 from money where order_id = ? and kind = 'charge')",
            args: [orderId, amount, chargeId, at, orderId],
          },
          {
            sql: "select stripe_id, amount_grosz from money where order_id = ? and kind = 'charge'",
            args: [orderId],
          },
        ],
        "write",
      );
      const matches = charges.rows.length === 1 &&
        String(charges.rows[0].stripe_id) === chargeId &&
        Number(charges.rows[0].amount_grosz) === amount;
      if (!matches) throw new Error("charge conflict");
      return moved.rowsAffected === 1 ? "paid" : "already";
    },

    async markExpired(orderId, at, pi) {
      const res = await db.execute({
        sql: "update orders set state = 'expired', expired_at = ?, email = null, name = null, phone = null, ship_to = null, ip_hash = null where id = ? and state = 'awaiting_payment' and stripe_pi is ?",
        args: [at, orderId, pi],
      });
      return res.rowsAffected === 1;
    },

    async recordMoney(orderId, kind, amount, stripeId, at) {
      const res = await db.execute({
        sql: "insert into money (order_id, kind, amount_grosz, stripe_id, at) select ?, ?, ?, ?, ? where not exists (select 1 from money where stripe_id = ? and kind = ? and order_id = ? and amount_grosz = ?)",
        args: [orderId, kind, amount, stripeId, at, stripeId, kind, orderId, amount],
      });
      return res.rowsAffected === 1;
    },

    async rebuildPaid(r: RebuildInput) {
      const items = itemsOf(r.lines);
      const total = items + r.shipGrosz;
      const statements: Statement[] = [];
      for (const l of r.lines) {
        statements.push({
          sql: "insert into offers (id, free, received) values (?, 0, 0) on conflict (id) do nothing",
          args: [l.offerId],
        });
        statements.push({
          sql: "select max(0, ? - free) as units from offers where id = ?",
          args: [l.qty, l.offerId],
        });
        statements.push({
          sql: "update offers set received = received + max(0, ? - free), free = free + max(0, ? - free) where id = ?",
          args: [l.qty, l.qty, l.offerId],
        });
      }
      statements.push({
        sql: "insert into orders (id, idem_key, request_hash, state, hold_until, ip_hash, email, name, phone, ship_to, ship_method, items_grosz, ship_grosz, total_grosz, stripe_pi, created_at, paid_at) values (?, null, null, 'paid', ?, null, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [
          r.orderId,
          r.created,
          r.email,
          r.name,
          r.phone,
          JSON.stringify(r.shipTo),
          r.shipMethod,
          items,
          r.shipGrosz,
          total,
          r.stripePi,
          r.created,
          r.now,
        ],
      });
      for (const l of r.lines) {
        statements.push({
          sql: "insert into order_lines (order_id, offer_id, title, unit_grosz, qty) values (?, ?, ?, ?, ?)",
          args: [r.orderId, l.offerId, l.title, l.unitGrosz, l.qty],
        });
      }
      statements.push({
        sql: "insert into money (order_id, kind, amount_grosz, stripe_id, at) values (?, 'charge', ?, ?, ?)",
        args: [r.orderId, r.amount, r.chargeId, r.now],
      });

      const results = await db.batch(statements, "write");
      const short: { offerId: string; units: number }[] = [];
      r.lines.forEach((l, i) => {
        const units = Number(results[3 * i + 1].rows[0].units);
        if (units > 0) short.push({ offerId: l.offerId, units });
      });
      return { short };
    },

    async addUnits(offerId, n) {
      const results = await db.batch(
        [
          {
            sql: "insert into offers (id, free, received) values (?, 0, 0) on conflict (id) do nothing",
            args: [offerId],
          },
          {
            sql: "update offers set free = free + ?, received = received + ? where id = ?",
            args: [n, n, offerId],
          },
          { sql: "select free from offers where id = ?", args: [offerId] },
        ],
        "write",
      );
      return Number(results[2].rows[0].free);
    },

    async stock() {
      const { rows } = await db.execute({
        sql: "select f.id as offer_id, f.free + coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.offer_id = f.id and o.state = 'awaiting_payment'), 0) as unsold from offers f order by f.id",
        args: [],
      });
      return rows.map((row) => ({
        offerId: String(row.offer_id),
        unsold: Number(row.unsold),
      }));
    },

    async orderView(orderId) {
      return viewOf(
        db,
        "select id, state, idem_key, stripe_pi, total_grosz, hold_until from orders where id = ?",
        orderId,
      );
    },

    async orderByPi(pi) {
      return viewOf(
        db,
        "select id, state, idem_key, stripe_pi, total_grosz, hold_until from orders where stripe_pi = ?",
        pi,
      );
    },

    async orderSummariesByPi(ids) {
      const unique = [...new Set(ids)];
      const summaries = new Map<string, Pick<OrderView, "state" | "totalGrosz">>();
      for (let i = 0; i < unique.length; i += 100) {
        const chunk = unique.slice(i, i + 100);
        const { rows } = await db.execute({
          sql: `select stripe_pi, state, total_grosz from orders where stripe_pi in (${chunk.map(() => "?").join(", ")})`,
          args: chunk,
        });
        for (const row of rows) {
          summaries.set(String(row.stripe_pi), {
            state: row.state as OrderView["state"],
            totalGrosz: Number(row.total_grosz),
          });
        }
      }
      return summaries;
    },

    async endedHolds(now) {
      const { rows } = await db.execute({
        sql: "select id from orders where state = 'awaiting_payment' and hold_until <= ? order by hold_until, id",
        args: [now],
      });
      return rows.map((row) => String(row.id));
    },

    // The last part: an unsent order whose money went back is no longer to send, but its owner must still see it.
    paidOrders: (since) =>
      readPaid(
        db,
        `o.paid_at >= ? or p.at >= ? or (${TO_SEND})
          or (p.order_id is null and exists (select 1 from money m where m.order_id = o.id and m.at >= ?))`,
        [since, since, since],
      ),

    ordersById: async (ids) => (ids.length ? readPaid(db, `o.id in (${marks(ids)})`, ids) : []),

    async buyers() {
      const { rows } = await db.execute({
        sql: "select id, name, email from orders where state = 'paid' order by paid_at desc",
        args: [],
      });
      return rows.map((row) => ({ orderId: String(row.id), name: String(row.name), email: String(row.email) }));
    },

    async markSent(orderId, tracking, at) {
      const res = await db.execute({
        sql: `insert into shipments (order_id, tracking, at) select o.id, ?, ? from orders o where o.id = ? and ${TO_SEND}`,
        args: [tracking, at, orderId],
      });
      return res.rowsAffected === 1;
    },

    async markEmailed(orderId, tracking) {
      await db.execute({
        sql: "update shipments set emailed = 1 where order_id = ? and tracking = ?",
        args: [orderId, tracking],
      });
    },

    async undoSent(orderId) {
      const res = await db.execute({ sql: "delete from shipments where order_id = ?", args: [orderId] });
      return res.rowsAffected === 1;
    },

    async shelf() {
      const { rows } = await db.execute({
        sql: `select id, free, ${RESERVED} as reserved from offers order by id`,
        args: [],
      });
      return rows.map((row) => ({ offerId: String(row.id), free: Number(row.free), reserved: Number(row.reserved) }));
    },

    // A sale moves units from free to reserved and leaves the shelf as it is, so it never spoils a count.
    async setShelf(offerId, seen, count) {
      const added = count - seen;
      const results = await db.batch(
        [
          {
            sql: "insert into offers (id, free, received) values (?, 0, 0) on conflict (id) do nothing",
            args: [offerId],
          },
          {
            sql: `update offers set free = free + ?, received = received + ? where id = ? and free + ${RESERVED} = ? and free + ? >= 0`,
            args: [added, added, offerId, seen, added],
          },
          { sql: `select free + ${RESERVED} as shelf from offers where id = ?`, args: [offerId] },
        ],
        "write",
      );
      if (results[1].rowsAffected === 1) return "set";
      return Number(results[2].rows[0].shelf) === seen ? "reserved" : "changed";
    },

    // Never the owner's parcel table: a buyer's own orders must open without it.
    async ordersOf(email) {
      const { rows } = await db.execute({
        sql: `select ${BUYER_COLUMNS} from orders o join order_lines l on l.order_id = o.id
          where o.state = 'paid' and lower(o.email) = lower(?)
          order by o.paid_at desc, o.id, l.offer_id`,
        args: [email],
      });
      return withLines(rows, buyerOrder);
    },

    async hasUnsent(email) {
      const { rows } = await db.execute({
        sql: `select 1 from orders o
          where o.state = 'paid' and lower(o.email) = lower(?)
            and not exists (select 1 from shipments where order_id = o.id)
            and (select coalesce(sum(amount_grosz), 0) from money where order_id = o.id) > 0
          limit 1`,
        args: [email],
      });
      return rows.length > 0;
    },

    async moveOrders(from, to) {
      await db.execute({ sql: "update orders set email = ? where lower(email) = lower(?)", args: [to, from] });
    },

    async checks(expectedCharges) {
      const expected = JSON.stringify(Object.fromEntries(expectedCharges ?? []));
      const charges = await db.execute({
        sql: `with expected as (
  select key as order_id, value as charge_id from json_each(?)
)
select o.id
from orders o
left join expected x on x.order_id = o.id
left join money m on m.order_id = o.id and m.kind = 'charge'
where o.state = 'paid'
group by o.id, o.total_grosz, x.charge_id
having count(m.stripe_id) <> 1
  or min(m.amount_grosz) <> o.total_grosz
  or (x.charge_id is not null and min(m.stripe_id) is not x.charge_id)
order by o.id`,
        args: [expected],
      });
      const stock = await db.execute({
        sql: "select f.id from offers f where f.received <> f.free + coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.offer_id = f.id and o.state in ('awaiting_payment', 'paid')), 0) order by f.id",
        args: [],
      });
      const badCharges = charges.rows.map((row) => `charge ${String(row.id)}`);
      return [...badCharges, ...stock.rows.map((row) => `stock ${String(row.id)}`)];
    },
  };
}
