import type { FactKind, PeriodDays, ProductName, SalesFacts, VisitFacts } from "@/features/analytics/core/types/analyticsTypes";
import { DIRECT, LONGEST_DAYS, PERIODS } from "@/features/analytics/core/definitions/analyticsDefinitions";
import { addDays, shopDay } from "@/features/analytics/core/rules/shopDay";

// The public demo's numbers: made up, the same on every load, and ending today. The products are the shop's own.
const DAY = 86_400_000;
const SHIPPING = 2310;

const SOLD = [
  { productId: "eris", title: "HarmonicDyne x Z Reviews Eris 50mm Dynamic Driver Headphones", unitGrosz: 25900, left: 40 },
  { productId: "blessing", title: "Moondrop Blessing 3 In-Ear Monitor (IEM) Hybrid Earphones", unitGrosz: 35999, left: 9 },
  { productId: "l50", title: "TOPPING L50 Headphone Amp", unitGrosz: 16900, left: 1 },
  { productId: "momentum", title: "Sennheiser Momentum 5 Wireless Over-Ear ANC Headphones", unitGrosz: 39995, left: 14 },
  { productId: "k11", title: "FiiO K11 R2R Balanced Desktop DAC/Amp", unitGrosz: 17599, left: 17 },
  { productId: "lcdx", title: "Audeze LCD-X Open Back Headphone", unitGrosz: 119900, left: 3 },
];

const LOOKED = [
  { id: "hd800s", slug: "sennheiser-hd-800s-dynamic-open-back-headphones", name: "Sennheiser HD 800S Dynamic Open-back Headphones", share: 0.09, baskets: 0.008, left: 0 },
  { id: "k17", slug: "fiio-k17-desktop-dac-amp", name: "FiiO K17 Desktop DAC/Amp", share: 0.05, baskets: 0.005, left: 4 },
  { id: "a90", slug: "topping-a90-discrete-headphone-amp", name: "TOPPING A90 Discrete Headphone Amp", share: 0.03, baskets: 0.002, left: 6 },
];

const SOURCES: [source: string, share: number][] = [["google", 0.41], [DIRECT, 0.24], ["reddit", 0.14], ["youtube", 0.09], ["linkedin", 0.07]];
const MISSED: [words: string, share: number][] = [["airpods max", 0.011], ["hd 490 pro", 0.007], ["turntable", 0.004]];
const STEPS: [did: FactKind, share: number][] = [["visit", 1], ["product", 0.52], ["basket", 0.13], ["checkout", 0.06]];

const ORDERS_BY_WEEKDAY = [1, 2, 1, 0, 2, 3, 1];
const ordersOn = (ago: number) => Math.max(0, ORDERS_BY_WEEKDAY[ago % 7] - (ago > 90 && ago % 2 ? 1 : 0));
const visitorsOn = (ago: number) => Math.round(74 - ago * 0.18 + 13 * Math.sin(ago * 0.9) + 6 * Math.sin(ago * 2.3));

export function demoFacts(now: number): { today: string; sales: SalesFacts; visits: VisitFacts; names: ProductName[] } {
  const today = shopDay(now);
  const agos = Array.from({ length: LONGEST_DAYS }, (_, ago) => ago);
  const orders = agos.flatMap((ago) =>
    Array.from({ length: ordersOn(ago) }, (_, i) => {
      const { productId, title, unitGrosz } = SOLD[(ago * 5 + i * 2 + Math.floor(ago / 7)) % SOLD.length];
      return { id: `demo-${ago}-${i}`, paidAt: now - ago * DAY, totalGrosz: unitGrosz + SHIPPING, lines: [{ productId, title, unitGrosz, qty: 1 }] };
    })
  );
  const visitorsIn = (days: PeriodDays) => agos.slice(0, days).reduce((sum, ago) => sum + visitorsOn(ago), 0);

  return {
    today,
    sales: {
      orders,
      moneyBack: orders.filter((_, i) => i % 23 === 11).map((order) => ({ orderId: order.id, at: order.paidAt, grosz: -order.totalGrosz })),
      left: [...SOLD.map(({ productId, left }) => ({ productId, units: left })), ...LOOKED.map(({ id, left }) => ({ productId: id, units: left }))],
    },
    visits: {
      perDay: agos.flatMap((ago) => STEPS.map(([did, share]) => ({ did, day: addDays(today, -ago), people: Math.round(visitorsOn(ago) * share) }))),
      orderSources: orders.map((order, i) => ({ orderId: order.id, source: SOURCES[(i * 3) % SOURCES.length][0] })),
      tops: PERIODS.map((days) => {
        const people = (share: number) => Math.round(visitorsIn(days) * share);
        return {
          days,
          sources: SOURCES.map(([what, share]) => ({ what, people: people(share) })),
          products: LOOKED.map(({ slug, share }) => ({ what: slug, people: people(share) })),
          baskets: LOOKED.map(({ id, baskets }) => ({ what: id, people: people(baskets) })),
          missedSearches: MISSED.map(([what, share]) => ({ what, people: people(share) })),
        };
      }),
    },
    names: LOOKED.map(({ id, slug, name }) => ({ id, slug, name })),
  };
}
