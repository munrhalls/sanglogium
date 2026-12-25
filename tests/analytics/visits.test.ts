// Analytics proof, part 2: who is counted and what is kept (questions 4 to 7, 9 and 10 of docs/features/analytics/README.md).
// The shop's own recording code writes to a real libSQL database in memory. People are made up; their addresses are
// from the ranges kept for examples.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createStore } from "@/features/checkout/adapters/turso/store";
import { createSalesReader } from "@/features/analytics/adapters/turso/salesReader";
import { database } from "@/features/analytics/adapters/turso/database";
import { createVisitStore } from "@/features/analytics/adapters/turso/visitStore";
import { recordVisit } from "@/features/analytics/commands/recordVisit";
import { getReport } from "@/features/analytics/queries/getReport";
import { REPORTS_PER_MINUTE } from "@/features/analytics/core/definitions/analyticsDefinitions";
import { createVisitorLimit } from "@/platform/utils/visitorLimit";
import { startShop } from "./shop.mjs";

const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const CUBOT_PHONE =
  "Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36";

type Person = { ip: string | null; userAgent: string | null };
const ADA: Person = { ip: "203.0.113.7", userAgent: FIREFOX };
const BEN: Person = { ip: "198.51.100.20", userAgent: FIREFOX };
const CAT: Person = { ip: "203.0.113.7", userAgent: IPHONE }; // Ada's home, another device

const page = (path: string, referrer = "", source = "") => ({ did: "page", path, referrer, source });

async function openShop(start: string, { withVisits = true } = {}) {
  const { db, sql } = await startShop({ withVisits });
  let now = Date.parse(start);
  const clock = { now: () => now };
  const visits = createVisitStore(db);
  const ports = {
    visits,
    clock,
    limit: createVisitorLimit(REPORTS_PER_MINUTE, clock.now),
    secret: "proof-secret",
    databaseUrl: "libsql://shop.invalid",
  };
  return {
    db,
    sql,
    ports,
    setClock(text: string) {
      now = Date.parse(text);
    },
    send(person: Person, report: unknown, { host = "shop.invalid", change = {} } = {}) {
      const body = typeof report === "string" ? report : JSON.stringify(report);
      return recordVisit({ ...ports, ...change }, { body, ...person, host });
    },
    async count(table: string): Promise<number> {
      return Number((await sql(`select count(*) as n from ${table}`))[0].n);
    },
    async report() {
      const answer = await getReport({ visits, sales: createSalesReader(db), products: { bySlug: async () => [] }, clock });
      assert.ok(answer, "there is no report");
      return answer;
    },
  };
}

// A paid order, written by the checkout's own store.
async function paidOrder(db: Parameters<typeof createStore>[0], n: number, at: string): Promise<string> {
  const store = createStore(db);
  await store.addUnits("kite", 1);
  const held = await store.reserve({
    idemKey: `key-${n}`,
    requestHash: `hash-${n}`,
    ipHash: `ip-${n}`,
    lines: [{ offerId: "kite", qty: 1, unitGrosz: 1000, title: "Paper kite" }],
    email: "wren@meadow.invalid",
    name: "Wren Halloway",
    phone: "+48 600 417 017",
    shipTo: { regionCode: "PL", postalCode: "99-417", street: "Lanternfold Lane", streetNumber: "17", city: "Quillmarsh" },
    shipMethod: "courier",
    shipGrosz: 0,
    expectedTotal: 1000,
    replaces: null,
    now: Date.parse(at),
  });
  assert.ok(held.ok, "the checkout refused a proof order");
  assert.equal(await store.markPaid(held.orderId, `ch_${n}`, 1000, Date.parse(at)), "paid");
  return held.orderId;
}

test("4. a person is one visitor a day, however many pages they open, and a new one the next day", async () => {
  const shop = await openShop("2026-12-19T20:00:00+01:00");
  const opened = ["/", "/product/paper-kite", "/product/paper-kite", "/product/moss-lamp", "/checkout/address", "/checkout/address"];
  for (const path of opened) await shop.send(ADA, page(path));
  await shop.send(ADA, { did: "basket", productId: "kite" });
  await shop.send(ADA, { did: "basket", productId: "kite" });
  await shop.send(BEN, page("/"));
  await shop.send(CAT, page("/"));
  shop.setClock("2026-12-20T00:00:01+01:00"); // one second into the next Polish day
  await shop.send(ADA, page("/"));

  const { today, yesterday, periods } = await shop.report();
  assert.equal(yesterday.visitors, 3);
  assert.equal(today.visitors, 1);
  assert.deepEqual(periods[0].visits?.steps, [
    { did: "visit", people: 4 },
    { did: "product", people: 1 },
    { did: "basket", people: 1 },
    { did: "checkout", people: 1 },
    { did: "paid", people: 0 },
  ]);
});

test("4. a phone that changes its address inside its own IPv6 network stays one visitor", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  await shop.send({ ip: "2001:db8:1:2:aaaa::1", userAgent: IPHONE }, page("/"));
  await shop.send({ ip: "2001:db8:1:2:bbbb::2", userAgent: IPHONE }, page("/"));
  await shop.send({ ip: "2001:db8:1:3:aaaa::1", userAgent: IPHONE }, page("/")); // the neighbours
  assert.equal((await shop.report()).today.visitors, 2);
});

test("5. the first source of the day wins", async () => {
  const shop = await openShop("2026-12-19T10:00:00+01:00");
  await shop.send(ADA, page("/", "https://www.google.pl/"));
  await shop.send(ADA, page("/", "https://l.facebook.com/l.php"));
  await shop.send(ADA, page("/", "", "newsletter"));
  shop.setClock("2026-12-20T10:00:00+01:00");
  await shop.send(ADA, page("/", "https://l.facebook.com/l.php", "Newsletter"));
  assert.deepEqual(await shop.sql("select day, what from visits where did = 'visit' order by day"), [
    { day: "2026-12-19", what: "google" },
    { day: "2026-12-20", what: "newsletter" },
  ]);
});

test("5. each way in gets the name the owner knows", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  const cases: [referrer: string, utm: string, source: string][] = [
    ["", "", "direct"],
    ["https://www.google.pl/", "", "google"],
    ["android-app://com.google.android.googlequicksearchbox/", "", "google"],
    ["https://m.facebook.com/", "", "facebook"],
    ["https://t.co/abc", "", "x"],
    ["https://notgoogle.com/", "", "notgoogle.com"],
    ["https://www.blog.example/post?reader=wren", "", "blog.example"],
    ["https://www.shop.invalid/basket", "", "not known"],
    ["not an address", "", "direct"],
    ["https://www.google.pl/", "<b>x</b>", "google"],
    ["https://www.google.pl/", "spring-mail", "spring-mail"],
  ];
  for (const [i, [referrer, utm, source]] of cases.entries()) {
    const person = { ip: `203.0.113.${100 + i}`, userAgent: FIREFOX };
    await shop.send(person, page("/", referrer, utm));
    assert.deepEqual(await shop.sql("select what from visits"), [{ what: source }], `${referrer} ${utm}`);
    await shop.sql("delete from visits");
  }
});

test("5. a day that starts inside the checkout is not credited to the payment page", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  await shop.send(ADA, page("/checkout/success", "https://hooks.stripe.com/3d_secure_2"));
  assert.deepEqual(await shop.sql("select what from visits where did = 'visit'"), [{ what: "not known" }]);
});

test("6. bots, nonsense and the shop on someone's own computer are left out", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  const robots = [
    null,
    "",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/138.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
    "curl/8.5.0",
  ];
  for (const userAgent of robots) await shop.send({ ip: "203.0.113.50", userAgent }, page("/"));
  const nonsense: unknown[] = [
    "",
    "{",
    "null",
    "[]",
    "7",
    '"page"',
    { did: "page" },
    { did: "page", path: "product/paper-kite" },
    { did: "page", path: `/${"a".repeat(500)}` },
    { did: "basket" },
    { did: "basket", productId: "a b" },
    { did: "basket", productId: "x".repeat(101) },
    { did: "missed_search" },
    { did: "missed_search", words: "a" },
    { did: "missed_search", words: "bagpipe ".repeat(300) },
    { did: "paid", orderId: "1" },
    { did: "sale", grosz: 5 },
    { did: "visit", what: "google" },
  ];
  for (const report of nonsense) await shop.send(ADA, report);
  await shop.send(ADA, page("/"), { host: "localhost:3000" }); // someone's own computer, the live database
  await shop.send(ADA, page("/"), { change: { secret: "" } });
  assert.equal(await shop.count("visits"), 0);
  assert.equal(await shop.count("order_sources"), 0);

  await shop.send(ADA, page("/"), { host: "localhost:3000", change: { databaseUrl: "http://127.0.0.1:8080" } });
  await shop.send({ ip: "203.0.113.51", userAgent: CUBOT_PHONE }, page("/"));
  assert.equal(await shop.count("visits"), 2);
});

test("6. more than 60 reports a minute from one address are left out, and nobody else is", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  for (let i = 1; i <= 100; i += 1) await shop.send(ADA, page(`/product/thing-${i}`));
  await shop.send(BEN, page("/product/thing-1"));
  const looks = () => shop.count("visits where did = 'product'");
  assert.equal(await looks(), 61);
  shop.setClock("2026-12-20T10:01:00+01:00");
  await shop.send(ADA, page("/product/thing-101"));
  assert.equal(await looks(), 62);
});

test("6. changing addresses inside one IPv6 network does not get past the limit", async () => {
  const shop = await openShop("2026-12-20T10:00:00+01:00");
  for (let i = 1; i <= 100; i += 1) {
    await shop.send({ ip: `2001:db8:1:2::${i.toString(16)}`, userAgent: IPHONE }, page(`/product/thing-${i}`));
  }
  assert.equal(await shop.count("visits where did = 'product'"), 60);
});

test("7. nothing personal is stored, and no order holds a visitor code", async () => {
  const shop = await openShop("2026-12-19T10:00:00+01:00");
  await shop.send(ADA, page("/product/paper-kite", "https://www.google.pl/search?q=wren+halloway"));
  for (const words of ["wren@meadow.invalid", "+48 600 417 017", "(600) 417-017 5", " Paper   Kites "]) {
    await shop.send(ADA, { did: "missed_search", words });
  }
  const order = await paidOrder(shop.db, 1, "2026-12-19T10:05:00+01:00");
  await shop.send(ADA, { did: "paid", orderId: order });
  await shop.send(BEN, page("/", "https://www.facebook.com/"));
  await shop.send(BEN, { did: "paid", orderId: order }); // someone else opens the same receipt
  await shop.send(BEN, { did: "paid", orderId: "00000000-0000-4000-8000-000000000000" }); // no such order
  const unseen = await paidOrder(shop.db, 2, "2026-12-19T10:06:00+01:00");
  await shop.send(CAT, { did: "paid", orderId: unseen }); // a buyer who was never counted
  shop.setClock("2026-12-20T10:00:00+01:00");
  await shop.send(ADA, page("/"));

  const sources = await shop.sql("select * from order_sources");
  assert.deepEqual(sources, [{ order_id: order, source: "google" }]);
  assert.deepEqual(await shop.sql("select did, what from visits order by day, did, what"), [
    { did: "missed_search", what: "paper kites" },
    { did: "product", what: "paper-kite" },
    { did: "visit", what: "facebook" },
    { did: "visit", what: "google" },
    { did: "visit", what: "direct" },
  ]);
  const visits = await shop.sql("select * from visits");
  assert.deepEqual(Object.keys(visits[0]).sort(), ["day", "did", "visitor", "what"]);
  const codes = [...new Set(visits.map((row) => String(row.visitor)))];
  assert.equal(codes.length, 3); // Ben, and Ada once for each day
  for (const code of codes) {
    assert.match(code, /^[0-9a-f]{32}$/);
    assert.ok(!JSON.stringify(sources).includes(code));
  }
  assert.ok(!JSON.stringify(visits).includes(order));
});

test("8. a visit that cannot be stored is never an error for the shopper", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const shop = await openShop("2026-12-20T10:00:00+01:00", { withVisits: false });
  await shop.send(ADA, page("/"));
  assert.equal(logged.mock.callCount(), 1);
});

test("9. visits older than 200 days are gone after the next visit", async () => {
  const shop = await openShop("2026-06-01T12:00:00+02:00");
  const everything = [
    page("/product/paper-kite"),
    page("/checkout/address"),
    { did: "basket", productId: "kite" },
    { did: "missed_search", words: "bagpipe" },
  ];
  for (const report of everything) await shop.send(ADA, report);
  shop.setClock("2026-06-02T12:00:00+02:00");
  await shop.send(ADA, page("/"));
  shop.setClock("2026-12-19T12:00:00+01:00"); // 2 June is exactly 200 days back
  await shop.send(BEN, page("/"));
  assert.deepEqual(await shop.sql("select distinct day from visits order by day"), [{ day: "2026-06-02" }, { day: "2026-12-19" }]);
});

test("10. thirty visitors at the same moment all reach the database, none waiting for another", async (t) => {
  t.mock.method(console, "error", () => {}); // this database never answers, so every report ends in a logged failure
  let asked = 0;
  let everyoneAsked = () => {};
  const together = new Promise<void>((resolve) => {
    everyoneAsked = resolve;
  });
  const server = createServer(() => {
    asked += 1;
    if (asked === 30) everyoneAsked();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.DATABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const shop = await openShop("2026-12-20T10:00:00+01:00");
  const reports = Array.from({ length: 30 }, (_, i) =>
    shop.send({ ip: `198.51.100.${i + 1}`, userAgent: FIREFOX }, page("/"), {
      change: { visits: createVisitStore(database) },
    }),
  );
  await Promise.race([together, new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
  const askedTogether = asked;
  server.close();
  server.closeAllConnections();
  await Promise.all(reports);
  assert.equal(askedTogether, 30);
});
