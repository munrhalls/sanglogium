// fixtures: reserve.mjs
// design: P4
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { evidence, startCluster, waitForLockWait, withDb } from './harness.mjs';
import {
  ADDRESS,
  CONTACT,
  FLUX,
  LAST,
  NOW,
  OFFERS,
  PLENTY,
  QUILL,
  REGISTRY,
  TABLES,
  at,
  bulkOffers,
  cmd,
  conserved,
  counts,
  importOffers,
  line,
  minStock,
  mulberry32,
  offerWith,
  release,
  reserve,
  stock,
} from './fixtures/reserve.mjs';

const ZERO = { orders: 0, order_lines: 0, order_contacts: 0, payments: 0, payment_events: 0 };
const ONE = { orders: 1, order_lines: 1, order_contacts: 1, payments: 1, payment_events: 1 };

let clusterReady;
function cluster() {
  clusterReady ??= startCluster();
  return clusterReady;
}

after(async () => {
  const started = await clusterReady?.catch(() => null);
  if (started) await started.stop();
});

async function exec(session, sql) {
  const { err } = await session.run(sql);
  if (/^ERROR:/m.test(err)) throw new Error(err.trim());
}

function pick(row, keys) {
  return Object.fromEntries(keys.map((k) => [k, row[k]]));
}

// Two distinct owners race for the same stock. The holder commits its reservation
// inside an open transaction; the waiter must be blocked on a Lock before the commit.
async function race(db, holderCmd, waiterCmd) {
  const holder = await db.appSession();
  const waiter = await db.appSession();
  await exec(holder, 'begin;');
  const held = await reserve(holder, holderCmd, NOW);
  const waiterPid = await waiter.pid();
  const pending = reserve(waiter, waiterCmd, NOW);
  pending.catch(() => {});
  await waitForLockWait(db.admin, waiterPid);
  await exec(holder, 'commit;');
  const waited = await pending;
  return { held, waited };
}

test('P4 baseline: one buyer reserves the last unit into one order, one reservation and one create event', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();
    const r = await reserve(app, cmd('base', { lines: [line(QUILL, 1)] }), NOW);
    assert.equal(r.outcome, 'created');
    assert.equal(r.order_id, 'ord_base');
    assert.equal(r.payment_id, 'pay_base');
    assert.equal(await stock(db.admin, QUILL), 0);

    const [order] = await db.admin.rows("select * from checkout.orders where order_id = 'ord_base'");
    assert.equal(order.checkout_id, 'chk_base');
    assert.equal(order.request_key, 'key_base');
    assert.equal(order.request_digest, 'rq_base');
    assert.equal(order.quote_digest, 'qt_base');
    assert.equal(order.basket_digest, 'bk_base');
    assert.equal(order.owner_kind, 'member');
    assert.equal(order.member_id, 'usr_base');
    assert.equal(order.guest_hash, null);
    assert.equal(order.service_id, 'svc_parcel_economy');
    assert.equal(order.goods_gross_grosz, 123000);
    assert.equal(order.shipping_gross_grosz, 2460);
    assert.equal(order.gross_grosz, 125460);
    assert.equal(order.vat_grosz, 23460);
    assert.equal(order.allocation, 'reserved');
    assert.equal(Date.parse(order.hold_deadline), Date.parse(at(15)));
    assert.equal(Date.parse(order.created_at), Date.parse(NOW));

    const lines = await db.admin.rows("select * from checkout.order_lines where order_id = 'ord_base'");
    assert.equal(lines.length, 1);
    assert.deepEqual(pick(lines[0], ['product_id', 'quantity', 'title', 'version', 'unit_gross_grosz', 'vat_bps', 'weight_g', 'length_mm', 'width_mm', 'height_mm']), {
      product_id: 'prod-zq7-quillfeather',
      quantity: 1,
      title: 'Quillfeather amplifier',
      version: 1,
      unit_gross_grosz: 123000,
      vat_bps: 2300,
      weight_g: 14200,
      length_mm: 430,
      width_mm: 310,
      height_mm: 180,
    });

    const [contact] = await db.admin.rows("select * from checkout.order_contacts where order_id = 'ord_base'");
    assert.deepEqual(contact.contact, CONTACT);
    assert.deepEqual(contact.address, ADDRESS);
    assert.deepEqual(contact.registry, REGISTRY);

    const [payment] = await db.admin.rows("select * from checkout.payments where order_id = 'ord_base'");
    assert.equal(payment.payment_id, 'pay_base');
    assert.equal(payment.create_version, 1);
    assert.equal(Date.parse(payment.next_sync_at), Date.parse(NOW));

    const events = await db.admin.rows("select * from checkout.payment_events where payment_id = 'pay_base' order by seq");
    assert.equal(events.length, 1);
    assert.deepEqual(pick(events[0], ['seq', 'fact_key', 'kind', 'operation_id', 'amount_grosz', 'currency']), {
      seq: 1,
      fact_key: 'create/1',
      kind: 'create_requested',
      operation_id: 'create/pay_base/1',
      amount_grosz: 125460,
      currency: 'PLN',
    });

    assert.deepEqual(await counts(db.admin), ONE);
    assert.equal(await conserved(db.admin), true);
    evidence('reserve-1', { outcome: r.outcome, gross_grosz: 125460, counts: await counts(db.admin) });
  });
});

test('P4 race for the last unit: the blocked second owner returns insufficient, with either owner holding first', async () => {
  const runs = [];
  for (const [holder, waiter] of [['a', 'b'], ['b', 'a']]) {
    await withDb(await cluster(), async (db) => {
      await importOffers(db.admin, OFFERS);
      const { held, waited } = await race(
        db,
        cmd(holder, { lines: [line(QUILL, 1)] }),
        cmd(waiter, { lines: [line(QUILL, 1)] }),
      );
      assert.equal(held.outcome, 'created');
      assert.equal(waited.outcome, 'insufficient');
      assert.equal(waited.product_id, QUILL);
      assert.deepEqual(await counts(db.admin), ONE);
      assert.equal(await stock(db.admin, QUILL), 0);
      assert.equal(await conserved(db.admin), true);
      runs.push({ holder, waiter, held: held.outcome, waited: waited.outcome });
    });
  }
  evidence('reserve-2', { runs });
});

test('P4 partial failure: a shortfall on the second SKU rolls back the first decrement and writes no rows', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();
    const prior = await reserve(app, cmd('prior', { lines: [line(LAST, 1)] }), NOW);
    assert.equal(prior.outcome, 'created');
    const before = await counts(db.admin);
    assert.equal(before.orders, 1);

    const r = await reserve(app, cmd('part', { lines: [line(FLUX, 1), line(LAST, 1)] }), NOW);
    assert.equal(r.outcome, 'insufficient');
    assert.equal(r.product_id, LAST);
    assert.equal(await stock(db.admin, FLUX), 2);
    assert.equal(await stock(db.admin, LAST), 0);
    assert.deepEqual(await counts(db.admin), before);
    assert.equal(await conserved(db.admin), true);
    evidence('reserve-3', { outcome: r.outcome, product_id: r.product_id, fluxcord_available: 2 });
  });
});

test('P4 replay: the same command returns the original ids and moves stock once, even after the hold deadline', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();
    const c = cmd('rep', { lines: [line(FLUX, 1)] });
    assert.equal((await reserve(app, c, NOW)).outcome, 'created');

    const again = await reserve(app, c, NOW);
    assert.equal(again.outcome, 'replay');
    assert.equal(again.order_id, 'ord_rep');
    assert.equal(again.payment_id, 'pay_rep');
    assert.equal(await stock(db.admin, FLUX), 1);

    const late = await reserve(app, c, at(16));
    assert.equal(late.outcome, 'replay');
    assert.equal(late.order_id, 'ord_rep');
    assert.equal(await stock(db.admin, FLUX), 1);

    const before = await counts(db.admin);
    const unknown = await reserve(app, cmd('nobody', { lines: [line(FLUX, 1)], replay_only: true }), NOW);
    assert.equal(unknown.outcome, 'not_found');
    assert.deepEqual(await counts(db.admin), before);
    assert.equal(await stock(db.admin, FLUX), 1);
    evidence('reserve-4', { replay: again.outcome, late_replay: late.outcome, unknown: unknown.outcome });
  });
});

test('P4 changed payload: another digest under one owner and key, or another key under one checkout, conflicts and writes nothing', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();
    assert.equal((await reserve(app, cmd('chg', { lines: [line(PLENTY, 1)] }), NOW)).outcome, 'created');
    const before = await counts(db.admin);

    const digest = await reserve(app, cmd('chg', { lines: [line(PLENTY, 1)], request_digest: 'rq_chg_other' }), NOW);
    assert.equal(digest.outcome, 'conflict');
    const key = await reserve(app, cmd('chg', { lines: [line(PLENTY, 1)], request_key: 'key_chg_other' }), NOW);
    assert.equal(key.outcome, 'conflict');

    assert.deepEqual(await counts(db.admin), before);
    assert.equal(await stock(db.admin, PLENTY), 49);
    evidence('reserve-5', { digest: digest.outcome, key: key.outcome });
  });
});

test('P4 concurrent duplicate: an identical command blocked behind the winner replays and stock moves once', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const c = cmd('dup', { lines: [line(FLUX, 1)] });
    const { held, waited } = await race(db, c, c);
    assert.equal(held.outcome, 'created');
    assert.equal(waited.outcome, 'replay');
    assert.equal(waited.order_id, 'ord_dup');
    assert.equal(waited.payment_id, 'pay_dup');
    assert.deepEqual(await counts(db.admin), ONE);
    assert.equal(await stock(db.admin, FLUX), 1);
    assert.equal(await conserved(db.admin), true);
    evidence('reserve-6', { held: held.outcome, waited: waited.outcome });
  });
});

test('P4 offer changes: a changed price, an offsetting pair or an unknown product is offer_changed and writes nothing', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();

    await importOffers(db.admin, [offerWith(QUILL, { unit_gross_grosz: 123100 })]);
    const price = await reserve(app, cmd('chg-price', { lines: [line(QUILL, 1)] }), NOW);
    assert.equal(price.outcome, 'offer_changed');
    assert.equal(price.product_id, QUILL);

    // +100 gr on fluxcord and -100 gr on plenty: the total is unchanged, the lines are not.
    await importOffers(db.admin, [
      offerWith(FLUX, { unit_gross_grosz: 6250 }),
      offerWith(PLENTY, { unit_gross_grosz: 900 }),
    ]);
    const pair = await reserve(app, cmd('pair', { lines: [line(FLUX, 1), line(PLENTY, 1)] }), NOW);
    assert.equal(pair.outcome, 'offer_changed');
    assert.ok([FLUX, PLENTY].includes(pair.product_id), `pair reported ${pair.product_id}`);

    const unknown = await reserve(app, cmd('ghost', { lines: [line('prod-zq7-ghost', 1)] }), NOW);
    assert.equal(unknown.outcome, 'offer_changed');
    assert.equal(unknown.product_id, 'prod-zq7-ghost');

    assert.deepEqual(await counts(db.admin), ZERO);
    assert.equal(await stock(db.admin, QUILL), 1);
    assert.equal(await stock(db.admin, FLUX), 2);
    assert.equal(await stock(db.admin, PLENTY), 50);
    evidence('reserve-7', { price: price.outcome, pair: pair.outcome, unknown: unknown.outcome });
  });
});

test('P4 money guards: each invalid money or line rule returns invalid and writes nothing', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    await importOffers(db.admin, bulkOffers(21));
    const app = await db.appSession();
    const base = cmd('inv', { lines: [line(PLENTY, 1)] });

    const cases = [
      ['gross +1', cmd('inv', { lines: [line(PLENTY, 1)], gross_grosz: base.gross_grosz + 1 })],
      ['vat +1', cmd('inv', { lines: [line(PLENTY, 1)], vat_grosz: base.vat_grosz + 1 })],
      ['duplicate line', cmd('inv', { lines: [line(PLENTY, 1), line(PLENTY, 1)] })],
      ['quantity 0', cmd('inv', { lines: [line(PLENTY, 0)] })],
      ['21 lines', cmd('inv', { lines: bulkOffers(21).map((o) => line(o.product_id, 1)) })],
    ];
    const seen = {};
    for (const [name, c] of cases) {
      const r = await reserve(app, c, NOW);
      assert.equal(r.outcome, 'invalid', name);
      assert.deepEqual(await counts(db.admin), ZERO, name);
      seen[name] = r.outcome;
    }

    // vat_bps 800 is an offer attribute, so the offer moves to version 2 and the command quotes version 2.
    await importOffers(db.admin, [offerWith(QUILL, { vat_bps: 800 })]);
    const vat = await reserve(app, cmd('vat', { lines: [line(QUILL, 1, { version: 2 })] }), NOW);
    assert.equal(vat.outcome, 'invalid');
    assert.deepEqual(await counts(db.admin), ZERO);
    seen['vat_bps 800'] = vat.outcome;
    evidence('reserve-8', { outcomes: seen });
  });
});

test('P4 quotas: 11 units, a second active order, a sixth owner and the 21st order in 24 h are quota; replay is never refused', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();

    const units = await reserve(app, cmd('q-units', { lines: [line(PLENTY, 11)] }), NOW);
    assert.equal(units.outcome, 'quota');
    assert.deepEqual(await counts(db.admin), ZERO);

    const first = cmd('q-owner', { lines: [line(PLENTY, 1)] });
    assert.equal((await reserve(app, first, NOW)).outcome, 'created');
    const second = cmd('q-owner-again', { owner: { kind: 'member', ref: 'usr_q-owner' }, lines: [line(PLENTY, 1)] });
    assert.equal((await reserve(app, second, NOW)).outcome, 'quota');

    for (const n of [2, 3, 4, 5]) {
      assert.equal((await reserve(app, cmd(`q-owner-${n}`, { lines: [line(PLENTY, 1)] }), NOW)).outcome, 'created');
    }
    assert.equal((await reserve(app, cmd('q-owner-6', { lines: [line(PLENTY, 1)] }), NOW)).outcome, 'quota');

    // All five active slots are full: the replay of the first order still returns its original ids.
    const replay = await reserve(app, first, NOW);
    assert.equal(replay.outcome, 'replay');
    assert.equal(replay.order_id, 'ord_q-owner');

    // Release the five active orders (stock returns), then fill the 24 h window to twenty.
    for (const tag of ['q-owner', 'q-owner-2', 'q-owner-3', 'q-owner-4', 'q-owner-5']) {
      await release(db.admin, `ord_${tag}`);
    }
    for (let i = 1; i <= 15; i += 1) {
      const tag = `q-day-${i}`;
      assert.equal((await reserve(app, cmd(tag, { lines: [line(PLENTY, 1)] }), NOW)).outcome, 'created', tag);
      await release(db.admin, `ord_${tag}`);
    }
    assert.equal((await counts(db.admin)).orders, 20);

    const twentyFirst = await reserve(app, cmd('q-day-21', { lines: [line(PLENTY, 1)] }), NOW);
    assert.equal(twentyFirst.outcome, 'quota');
    assert.equal((await counts(db.admin)).orders, 20);
    assert.equal(await stock(db.admin, PLENTY), 50);
    assert.equal(await conserved(db.admin), true);
    evidence('reserve-9', { units: units.outcome, second: 'quota', sixth: 'quota', replay: replay.outcome, twentyFirst: twentyFirst.outcome });
  });
});

test('P4 grants: the app role may execute reserve_order and cannot select, insert, update or delete any table', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const [fn] = await db.admin.rows(
      "select has_function_privilege('checkout_app', 'checkout.reserve_order(jsonb,timestamptz)', 'EXECUTE') as execute",
    );
    assert.equal(fn.execute, true);

    const tables = await db.admin.rows(
      TABLES.map((t) => `select '${t}' as tbl,
        has_table_privilege('checkout_app', 'checkout.${t}', 'SELECT') as sel,
        has_table_privilege('checkout_app', 'checkout.${t}', 'INSERT') as ins,
        has_table_privilege('checkout_app', 'checkout.${t}', 'UPDATE') as upd,
        has_table_privilege('checkout_app', 'checkout.${t}', 'DELETE') as del`).join(' union all '),
    );
    assert.equal(tables.length, TABLES.length);
    for (const row of tables) {
      assert.deepEqual([row.sel, row.ins, row.upd, row.del], [false, false, false, false], row.tbl);
    }

    const app = await db.appSession();
    const { err } = await app.run("update checkout.offers set available_units = 99 where product_id = 'prod-zq7-plenty';");
    assert.match(err, /^ERROR:.*permission denied/m);
    assert.equal(await stock(db.admin, PLENTY), 50);
    evidence('reserve-10', { execute: fn.execute, tables_checked: tables.length, direct_update: 'permission denied' });
  });
});

test('P4 conservation: seed 4242 mixed sequence keeps stock conserved after every command', async () => {
  await withDb(await cluster(), async (db) => {
    await importOffers(db.admin, OFFERS);
    const app = await db.appSession();
    const rng = mulberry32(4242);
    const roll = (n) => Math.floor(rng() * n);
    const products = [QUILL, FLUX, LAST, PLENTY];
    const active = [];
    const histogram = {};
    let lastKey = null;

    for (let i = 0; i < 30; i += 1) {
      const owner = { kind: 'member', ref: `usr_m${roll(6)}` };
      const key = rng() < 0.2 && lastKey !== null ? lastKey : `key_m${i}`;
      lastKey = key;
      const first = roll(4);
      const lines = [line(products[first], 1 + roll(3))];
      if (roll(2) === 1) lines.push(line(products[(first + 1 + roll(3)) % 4], 1 + roll(2)));

      const c = cmd(`m${i}`, { owner, request_key: key, lines });
      const r = await reserve(app, c, at(i));
      histogram[r.outcome] = (histogram[r.outcome] ?? 0) + 1;
      if (r.outcome === 'created') active.push(c.order_id);

      if (active.length > 0 && rng() < 0.4) {
        const id = active.splice(roll(active.length), 1)[0];
        await release(db.admin, id);
      }
      assert.equal(await conserved(db.admin), true, `stock not conserved after command ${i}`);
      assert.ok((await minStock(db.admin)) >= 0, `negative available_units after command ${i}`);
    }
    assert.ok((histogram.created ?? 0) > 0, 'sequence exercised no creation');
    evidence('reserve-11', { seed: 4242, commands: 30, histogram });
  });
});
