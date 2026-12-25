// Analytics proof, part 1: the numbers the owner reads (questions 1, 2, 3 and 8 of docs/features/analytics/README.md).
// A real libSQL database in memory; every order, refund and unit is written by the checkout's own store.
// Goods and people are made up. In question 1 the amounts are powers of two, so one order in the wrong place
// changes a sum in a way no other order can.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "@/features/checkout/adapters/turso/store";
import { createSalesReader } from "@/features/analytics/adapters/turso/salesReader";
import { createVisitStore } from "@/features/analytics/adapters/turso/visitStore";
import { getReport } from "@/features/analytics/queries/getReport";
import type { AnalyticsReport, FactKind } from "@/features/analytics/core/types/analyticsTypes";
import { formatPrice } from "@/platform/utils/price";
import { startShop } from "./shop.mjs";

const NOW = "2026-12-20T15:00:00+01:00";
const TODAY = "2026-12-20";
const KEEP_ALL = "2000-01-01";

const TOYS = Array.from({ length: 60 }, (_, i) => ({ id: `toy-${i}`, slug: `toy-${i}`, name: `Toy ${i}` }));
const GOODS = [
  { id: "kite", slug: "paper-kite", name: "Paper kite" },
  { id: "drum", slug: "tin-drum", name: "Tin drum" },
  { id: "lamp", slug: "moss-lamp", name: "Moss lamp" },
  { id: "horn", slug: "goat-horn", name: "Goat horn" },
  ...TOYS,
];

type Line = [id: string, qty: number, unitGrosz: number, title?: string];

async function openShop(now: string, { withVisits = true, namesDown = false } = {}) {
  const { db } = await startShop({ withVisits });
  const store = createStore(db);
  const visits = createVisitStore(db);
  const ports = {
    visits,
    sales: createSalesReader(db),
    clock: { now: () => Date.parse(now) },
    products: {
      async bySlug(slugs: string[]) {
        if (namesDown) throw new Error("the catalogue does not answer");
        return GOODS.filter((g) => slugs.includes(g.slug));
      },
    },
  };

  let n = 0;
  async function hold(at: string, lines: Line[], shipGrosz = 0) {
    n += 1;
    const goods = lines.map(([offerId, qty, unitGrosz, title = offerId]) => ({ offerId, qty, unitGrosz, title }));
    const total = goods.reduce((sum, l) => sum + l.qty * l.unitGrosz, shipGrosz);
    const held = await store.reserve({
      idemKey: `key-${n}`,
      requestHash: `hash-${n}`,
      ipHash: `ip-${n}`,
      lines: goods,
      email: `buyer-${n}@meadow.invalid`,
      name: "Wren Halloway",
      phone: "+48 600 417 017",
      shipTo: { regionCode: "PL", postalCode: "99-417", street: "Lanternfold Lane", streetNumber: "17", city: "Quillmarsh" },
      shipMethod: "courier",
      shipGrosz,
      expectedTotal: total,
      replaces: null,
      now: Date.parse(at),
    });
    assert.ok(held.ok, "the checkout refused a proof order");
    return { id: held.orderId, total, n };
  }

  async function sell(at: string, lines: Line[], shipGrosz = 0): Promise<string> {
    const order = await hold(at, lines, shipGrosz);
    assert.equal(await store.markPaid(order.id, `ch_${order.n}`, order.total, Date.parse(at)), "paid");
    return order.id;
  }

  // `people` different people each did one thing on `day`; gives their visitor codes.
  async function people(count: number, day: string, did: FactKind, what: string): Promise<string[]> {
    const codes = Array.from({ length: count }, (_, i) => `${did}-${what}-${day}-${i}`);
    for (const code of codes) await visits.add(day, code, [{ did, what }], KEEP_ALL);
    return codes;
  }

  async function report(): Promise<AnalyticsReport> {
    const answer = await getReport(ports);
    assert.ok(answer, "there is no report");
    return answer;
  }

  return { ports, store, visits, hold, sell, people, report };
}

test("1. sales, orders and averages match the checkout, at both edges of a Polish day", async () => {
  const shop = await openShop(NOW);
  await shop.store.addUnits("kite", 100);
  const orders: [at: string, grosz: number][] = [
    ["2026-12-20T00:00:00+01:00", 1], // today's first moment
    ["2026-12-19T23:59:59+01:00", 2], // yesterday's last
    ["2026-12-14T00:00:00+01:00", 4], // the 7 days begin
    ["2026-12-13T23:59:59+01:00", 8], // the 7 days before end
    ["2026-12-07T00:00:00+01:00", 16], // and begin
    ["2026-12-06T23:59:59+01:00", 32],
    ["2026-11-21T00:00:00+01:00", 64], // the 30 days begin
    ["2026-11-20T23:59:59+01:00", 128], // the 30 days before end
    ["2026-10-22T00:00:00+02:00", 256], // and begin, in summer time
    ["2026-10-21T23:59:59+02:00", 512],
    ["2026-09-22T00:00:00+02:00", 1024], // the 90 days begin
    ["2026-09-21T23:59:59+02:00", 2048], // the 90 days before end
    ["2026-06-24T00:00:00+02:00", 4096], // and begin
    ["2026-06-23T23:59:59+02:00", 8192], // too old for any number
  ];
  for (const [at, grosz] of orders) await shop.sell(at, [["kite", 1, grosz]]);
  await shop.hold("2026-12-20T14:00:00+01:00", [["kite", 1, 16384]]); // never paid
  const dropped = await shop.hold("2026-12-20T14:00:00+01:00", [["kite", 1, 32768]]);
  assert.ok(await shop.store.markExpired(dropped.id, Date.parse("2026-12-20T14:20:00+01:00"), null));

  const report = await shop.report();
  assert.deepEqual(report.today, { day: "2026-12-20", salesGrosz: 1, orders: 1, visitors: 0 });
  assert.deepEqual(report.yesterday, { day: "2026-12-19", salesGrosz: 2, orders: 1, visitors: 0 });
  assert.deepEqual(
    report.periods.map((p) => [p.days, p.salesGrosz, p.orders, p.averageOrderGrosz, p.before.salesGrosz, p.before.orders]),
    [
      [7, 7, 3, 2, 24, 2],
      [30, 127, 7, 18, 384, 2],
      [90, 2047, 11, 186, 6144, 2],
    ],
  );
  for (const p of report.periods) {
    assert.equal(new Set(p.perDay.map((d) => d.day)).size, p.days);
    assert.equal(p.perDay.at(-1)?.day, TODAY);
    assert.equal(p.perDay.reduce((sum, d) => sum + d.salesGrosz, 0), p.salesGrosz);
    assert.equal(p.perDay.reduce((sum, d) => sum + d.orders, 0), p.orders);
  }
});

test("1. the day turns at midnight in Poland in summer time too", async () => {
  const shop = await openShop("2026-07-10T00:30:00+02:00"); // still 9 July in UTC
  await shop.store.addUnits("kite", 10);
  await shop.sell("2026-07-10T00:00:00+02:00", [["kite", 1, 1]]);
  await shop.sell("2026-07-09T23:59:59+02:00", [["kite", 1, 2]]);
  const { today, yesterday } = await shop.report();
  assert.deepEqual([today.day, today.salesGrosz, yesterday.salesGrosz], ["2026-07-10", 1, 2]);
});

test("1. money that went back counts on the day it went, whenever its order was paid", async () => {
  const shop = await openShop(NOW);
  await shop.store.addUnits("kite", 10);
  const earlier = await shop.sell("2026-12-10T12:00:00+01:00", [["kite", 1, 1000]]);
  const today = await shop.sell("2026-12-20T10:00:00+01:00", [["kite", 1, 2000]]);
  const money = shop.store.recordMoney;
  await money(earlier, "dispute", -700, "txn_1", Date.parse("2026-12-13T23:59:59+01:00"));
  await money(earlier, "refund", -300, "re_1", Date.parse("2026-12-14T00:00:00+01:00"));
  await money(today, "refund", -2000, "re_2", Date.parse("2026-12-20T11:00:00+01:00"));
  await money(today, "refund_failed", 2000, "re_2", Date.parse("2026-12-20T11:00:00+01:00"));
  const week = (await shop.report()).periods[0];
  assert.deepEqual(
    [week.salesGrosz, week.refundedGrosz, week.orders, week.averageOrderGrosz, week.before.salesGrosz],
    [1700, 300, 1, 2000, 300],
  );
});

test("1. visitors of the period before show once all its days were counted, quiet days too", async () => {
  const shop = await openShop(NOW);
  await shop.people(2, "2026-06-20", "visit", "direct"); // counting began; nobody came on 24 June, where the 90 days before begin
  await shop.people(3, "2026-08-01", "visit", "direct");
  assert.equal((await shop.report()).periods[2].before.visitors, 3);

  const late = await openShop(NOW);
  await late.people(2, "2026-06-25", "visit", "direct"); // counting began one day into them
  assert.equal((await late.report()).periods[2].before.visitors, null);
});

test("1. money is written with both digits of its grosze, or with none", () => {
  const written = [90530, 90505, 90500, 0, 123450, -5010].map((grosze) => formatPrice(grosze).replace("\u00a0", " "));
  assert.deepEqual(written, ["PLN 905.30", "PLN 905.05", "PLN 905", "PLN 0", "PLN 1,234.50", "-PLN 50.10"]);
});

test("2. the sources add up to all visitors, all orders and all sales", async () => {
  const shop = await openShop(NOW);
  await shop.store.addUnits("kite", 20);
  const oldDay = "2026-11-10"; // in the 90 days, not in the 30
  const [oldBuyer] = await shop.people(1, oldDay, "visit", "direct");
  await shop.people(12, TODAY, "visit", "direct");
  const buyers: Record<string, string> = {};
  for (let i = 1; i <= 10; i += 1) {
    const source = `s${String(i).padStart(2, "0")}`;
    [buyers[source]] = await shop.people(11 - i, TODAY, "visit", source); // s01 brings 10 people, s10 one
  }
  [buyers["not known"]] = await shop.people(3, TODAY, "visit", "not known");

  const oldOrder = await shop.sell(`${oldDay}T12:00:00+01:00`, [["kite", 1, 1600]]);
  await shop.visits.addOrderSource(oldOrder, oldDay, oldBuyer);
  const buy = async (grosz: number, buyer?: string) => {
    const id = await shop.sell(`${TODAY}T10:00:00+01:00`, [["kite", 1, grosz]]);
    if (buyer) await shop.visits.addOrderSource(id, TODAY, buyer);
    return id;
  };
  const refunded = await buy(100, buyers.s01);
  await buy(200, buyers.s10);
  await buy(400, buyers["not known"]);
  await buy(800); // its receipt never reported
  await shop.store.recordMoney(refunded, "refund", -30, "re_1", Date.parse(`${TODAY}T11:00:00+01:00`));
  await shop.store.recordMoney(oldOrder, "refund", -50, "re_2", Date.parse(`${TODAY}T11:00:00+01:00`));

  const { periods } = await shop.report();
  for (const p of periods) {
    assert.ok(p.visits);
    const sum = (of: (row: (typeof p.visits.sources)[number]) => number) => p.visits!.sources.reduce((s, row) => s + of(row), 0);
    assert.equal(sum((row) => row.visitors), p.visits.visitors);
    assert.equal(p.perDay.reduce((s, d) => s + d.visitors, 0), p.visits.visitors);
    assert.equal(sum((row) => row.orders), p.orders);
    assert.equal(sum((row) => row.salesGrosz), p.salesGrosz);
  }
  assert.deepEqual(
    periods[1].visits?.sources.map((row) => [row.source, row.visitors, row.orders, row.salesGrosz]),
    [
      ["direct", 12, 0, -50],
      ["s01", 10, 1, 70],
      ["s02", 9, 0, 0],
      ["s03", 8, 0, 0],
      ["s04", 7, 0, 0],
      ["s05", 6, 0, 0],
      ["s06", 5, 0, 0],
      ["s07", 4, 0, 0],
      ["s10", 1, 1, 200], // one visitor, but an order
      ["everything else", 5, 0, 0],
      ["not known", 3, 2, 1200],
    ],
  );
});

test("3. best sellers, looked-at and not-found lists show the right rows and units left", async () => {
  const shop = await openShop(NOW);
  for (const [id, units] of [["kite", 10], ["drum", 1], ["lamp", 4], ["horn", 5]] as const) await shop.store.addUnits(id, units);
  await shop.sell("2026-11-10T12:00:00+01:00", [["horn", 1, 900, "Goat horn"]]); // in the 90 days, not in the 30
  await shop.sell("2026-12-18T12:00:00+01:00", [["kite", 2, 1000, "Paper kite"]], 1500);
  await shop.sell("2026-12-19T12:00:00+01:00", [["kite", 1, 1200, "Paper kite, blue"], ["drum", 1, 5000, "Tin drum"]], 1500);
  await shop.hold("2026-12-20T14:55:00+01:00", [["lamp", 1, 700, "Moss lamp"]]); // someone is paying for one now
  await shop.people(20, TODAY, "product", "no-longer-in-the-shop");
  await shop.people(9, TODAY, "product", "paper-kite");
  await shop.people(5, TODAY, "product", "moss-lamp");
  await shop.people(4, TODAY, "product", "goat-horn");
  await shop.people(2, TODAY, "basket", "lamp");
  await shop.people(3, TODAY, "missed_search", "bagpipe");
  await shop.people(1, TODAY, "missed_search", "kazoo");

  const [week, month, quarter] = (await shop.report()).periods;
  assert.equal(week.salesGrosz, 11200); // goods 8200 and shipping 3000
  assert.deepEqual(week.sold, [
    { productId: "drum", title: "Tin drum", units: 1, grosz: 5000, left: 0 },
    { productId: "kite", title: "Paper kite, blue", units: 3, grosz: 3200, left: 7 },
  ]);
  const lamp = { slug: "moss-lamp", name: "Moss lamp", people: 5, baskets: 2, left: 3 };
  const horn = { slug: "goat-horn", name: "Goat horn", people: 4, baskets: 0, left: 4 };
  assert.deepEqual(week.visits?.looked, [lamp, horn]);
  assert.deepEqual(month.visits?.looked, [lamp, horn]);
  assert.deepEqual(quarter.visits?.looked, [lamp]);
  assert.deepEqual(week.visits?.missedSearches, [
    { what: "bagpipe", people: 3 },
    { what: "kazoo", people: 1 },
  ]);
});

test("3. a product nobody bought is listed even when 60 busier ones all sold", async () => {
  const shop = await openShop(NOW);
  for (const toy of TOYS) {
    await shop.store.addUnits(toy.id, 1);
    await shop.sell("2026-12-19T12:00:00+01:00", [[toy.id, 1, 100]]);
    await shop.people(2, TODAY, "product", toy.slug);
  }
  await shop.people(1, TODAY, "product", "moss-lamp");
  assert.deepEqual((await shop.report()).periods[0].visits?.looked?.map((row) => row.name), ["Moss lamp"]);
});

test("8. sales stay on the page when visits or product names cannot be read", async (t) => {
  t.mock.method(console, "error", () => {}); // the shop logs what it could not read
  const uncounted = await openShop(NOW, { withVisits: false });
  await uncounted.store.addUnits("kite", 5);
  await uncounted.sell("2026-12-20T10:00:00+01:00", [["kite", 1, 500]]);
  const bare = await uncounted.report();
  assert.equal(bare.today.salesGrosz, 500);
  assert.equal(bare.countingSince, null);
  assert.deepEqual(bare.periods.map((p) => p.visits), [null, null, null]);

  const nameless = await openShop(NOW, { namesDown: true });
  await nameless.store.addUnits("kite", 5);
  await nameless.sell("2026-12-20T10:00:00+01:00", [["kite", 1, 500]]);
  await nameless.people(1, TODAY, "visit", "direct");
  await nameless.people(1, TODAY, "product", "moss-lamp");
  const { today, periods } = await nameless.report();
  assert.equal(today.salesGrosz, 500);
  assert.equal(periods[0].visits?.visitors, 1);
  assert.equal(periods[0].visits?.looked, null);

  const down = { read: async () => { throw new Error("the sales do not answer"); } };
  assert.equal(await getReport({ ...nameless.ports, sales: down }), null);
});
