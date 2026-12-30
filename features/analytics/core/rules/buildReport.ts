import type {
  AnalyticsReport,
  DayNumbers,
  FactKind,
  LookedRow,
  People,
  PeriodDays,
  PeriodReport,
  ProductName,
  SalesFacts,
  SoldRow,
  SourceRow,
  Step,
  VisitFacts,
  VisitNumbers,
} from "@/features/analytics/core/types/analyticsTypes";
import {
  EVERYTHING_ELSE,
  NOT_KNOWN,
  PERIODS,
  ROWS_SHOWN,
  SOURCES_SHOWN,
} from "@/features/analytics/core/definitions/analyticsDefinitions";
import { addDays, shopDay } from "@/features/analytics/core/rules/shopDay";

type Input = {
  today: string;
  sales: SalesFacts;
  visits: VisitFacts | null;
  names: ProductName[] | null;
};

type DatedOrder = SalesFacts["orders"][number] & { day: string };
type DatedMoneyBack = SalesFacts["moneyBack"][number] & { day: string };
type Facts = {
  today: string;
  orders: DatedOrder[];
  moneyBack: DatedMoneyBack[];
  left: SalesFacts["left"];
  visits: VisitFacts | null;
  countingSince: string | null;
};
type DayRange = { from: string; to: string }; // both ends inclusive
type Top = VisitFacts["tops"][number];

export function buildReport(input: Input): AnalyticsReport {
  const facts = readFacts(input);
  return {
    today: dayNumbers(facts, facts.today),
    yesterday: dayNumbers(facts, addDays(facts.today, -1)),
    countingSince: facts.countingSince,
    periods: PERIODS.map((days) => buildPeriod(facts, input.names, days)),
  };
}

function readFacts({ today, sales, visits }: Input): Facts {
  return {
    today,
    orders: sales.orders.map((order) => ({ ...order, day: shopDay(order.paidAt) })),
    moneyBack: sales.moneyBack.map((back) => ({ ...back, day: shopDay(back.at) })),
    left: sales.left,
    visits,
    countingSince: findCountingSince(visits),
  };
}

function findCountingSince(visits: VisitFacts | null): string | null {
  if (!visits) return null;
  const days = visits.perDay.filter((row) => row.did === "visit").map((row) => row.day);
  if (days.length === 0) return null;
  return days.reduce((first, day) => (day < first ? day : first));
}

function visitorsOn(visits: VisitFacts | null, day: string): number {
  return visits?.perDay.find((row) => row.did === "visit" && row.day === day)?.people ?? 0;
}

function inRange(range: DayRange, day: string): boolean {
  return range.from <= day && day <= range.to;
}

function daysFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

function sumOf<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((sum, item) => sum + value(item), 0);
}

function salesOf(orders: DatedOrder[], back: DatedMoneyBack[]): number {
  return sumOf(orders, (order) => order.totalGrosz) + sumOf(back, (row) => row.grosz);
}

function unitsLeft(left: SalesFacts["left"], productId: string): number | null {
  return left.find((row) => row.productId === productId)?.units ?? null;
}

function dayNumbers(facts: Facts, day: string): DayNumbers {
  const orders = facts.orders.filter((order) => order.day === day);
  const back = facts.moneyBack.filter((row) => row.day === day);
  return {
    day,
    salesGrosz: salesOf(orders, back),
    orders: orders.length,
    visitors: visitorsOn(facts.visits, day),
  };
}

function buildPeriod(facts: Facts, names: ProductName[] | null, days: PeriodDays): PeriodReport {
  const now: DayRange = { from: addDays(facts.today, 1 - days), to: facts.today };
  const orders = facts.orders.filter((order) => inRange(now, order.day));
  const back = facts.moneyBack.filter((row) => inRange(now, row.day));
  const sold = soldRows(orders, facts.left); // all sold products; the output keeps ROWS_SHOWN
  const backGrosz = sumOf(back, (row) => row.grosz);
  return {
    days,
    salesGrosz: salesOf(orders, back),
    refundedGrosz: 0 - backGrosz, // 0 - x, not -x: never -0
    orders: orders.length,
    averageOrderGrosz:
      orders.length === 0
        ? null
        : Math.round(sumOf(orders, (order) => order.totalGrosz) / orders.length),
    before: beforeNumbers(facts, days),
    perDay: daysFrom(now.from, days).map((day) => dayNumbers(facts, day)),
    sold: sold.slice(0, ROWS_SHOWN),
    visits: buildVisits(facts, now, days, orders, back, sold, names),
  };
}

function beforeNumbers(facts: Facts, days: PeriodDays): PeriodReport["before"] {
  const before: DayRange = {
    from: addDays(facts.today, 1 - 2 * days),
    to: addDays(facts.today, -days),
  };
  const orders = facts.orders.filter((order) => inRange(before, order.day));
  const back = facts.moneyBack.filter((row) => inRange(before, row.day));
  const counted = facts.countingSince !== null && facts.countingSince <= before.from;
  return {
    salesGrosz: salesOf(orders, back),
    orders: orders.length,
    visitors: counted
      ? sumOf(daysFrom(before.from, days), (day) => visitorsOn(facts.visits, day))
      : null,
  };
}

// Every sold product of the orders, best first.
function soldRows(orders: DatedOrder[], left: SalesFacts["left"]): SoldRow[] {
  const rows = new Map<string, SoldRow>();
  const oldestFirst = [...orders].sort((a, b) => a.paidAt - b.paidAt);
  for (const order of oldestFirst) {
    for (const line of order.lines) {
      const row = rows.get(line.productId) ?? {
        productId: line.productId,
        title: line.title,
        units: 0,
        grosz: 0,
        left: unitsLeft(left, line.productId),
      };
      row.title = line.title; // the order paid last wins
      row.units += line.qty;
      row.grosz += line.qty * line.unitGrosz;
      rows.set(line.productId, row);
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.grosz - a.grosz || a.title.localeCompare(b.title),
  );
}

function buildVisits(
  facts: Facts,
  now: DayRange,
  days: PeriodDays,
  orders: DatedOrder[],
  back: DatedMoneyBack[],
  sold: SoldRow[],
  names: ProductName[] | null,
): VisitNumbers | null {
  const visits = facts.visits;
  if (!visits) return null;
  const top: Top | undefined = visits.tops.find((entry) => entry.days === days);
  const visitors = sumOf(daysFrom(now.from, days), (day) => visitorsOn(visits, day));
  return {
    visitors,
    steps: stepsOf(visits, now, orders, facts.countingSince),
    sources: sourcesOf(visits, top?.sources ?? [], visitors, orders, back),
    looked: lookedRows(top, names, sold, facts.left),
    missedSearches: (top?.missedSearches ?? []).slice(0, ROWS_SHOWN),
  };
}

function stepsOf(
  visits: VisitFacts,
  now: DayRange,
  orders: DatedOrder[],
  countingSince: string | null,
): Step[] {
  const peopleOf = (did: FactKind): number =>
    sumOf(
      visits.perDay.filter((row) => row.did === did && inRange(now, row.day)),
      (row) => row.people,
    );
  const paid =
    countingSince === null ? 0 : orders.filter((order) => order.day >= countingSince).length;
  return [
    { did: "visit", people: peopleOf("visit") },
    { did: "product", people: peopleOf("product") },
    { did: "basket", people: peopleOf("basket") },
    { did: "checkout", people: peopleOf("checkout") },
    { did: "paid", people: paid },
  ];
}

// Every visitor, order and grosz of the period is in exactly one row.
function sourcesOf(
  visits: VisitFacts,
  sources: People[],
  visitors: number,
  orders: DatedOrder[],
  back: DatedMoneyBack[],
): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  const rowOf = (source: string): SourceRow => {
    const row = rows.get(source) ?? { source, visitors: 0, orders: 0, salesGrosz: 0 };
    rows.set(source, row);
    return row;
  };
  for (const { what, people } of sources) rowOf(what).visitors = people;

  const sourceByOrder = new Map(visits.orderSources.map((row) => [row.orderId, row.source] as const));
  const rowOfOrder = (orderId: string): SourceRow => rowOf(sourceByOrder.get(orderId) ?? NOT_KNOWN);
  for (const order of orders) {
    const row = rowOfOrder(order.id);
    row.orders += 1;
    row.salesGrosz += order.totalGrosz;
  }
  for (const money of back) rowOfOrder(money.orderId).salesGrosz += money.grosz;

  const notKnown = rowOf(NOT_KNOWN);
  rows.delete(NOT_KNOWN);
  // The busiest sources, and every source that brought an order or money.
  const named = [...rows.values()].filter((row, i) => i < SOURCES_SHOWN || row.orders !== 0 || row.salesGrosz !== 0);
  const everythingElse: SourceRow = {
    source: EVERYTHING_ELSE,
    visitors: visitors - sumOf(named, (row) => row.visitors) - notKnown.visitors,
    orders: 0,
    salesGrosz: 0,
  };
  return [
    ...named,
    ...[everythingElse, notKnown].filter((row) => row.visitors !== 0 || row.orders !== 0 || row.salesGrosz !== 0),
  ];
}

function lookedRows(
  top: Top | undefined,
  names: ProductName[] | null,
  sold: SoldRow[],
  left: SalesFacts["left"],
): LookedRow[] | null {
  if (!names) return null;
  const soldIds = new Set(sold.map((row) => row.productId));
  const baskets = top?.baskets ?? [];
  const rows: LookedRow[] = [];
  for (const product of top?.products ?? []) {
    const name = names.find((entry) => entry.slug === product.what);
    if (!name || soldIds.has(name.id)) continue;
    rows.push({
      slug: name.slug,
      name: name.name,
      people: product.people,
      baskets: baskets.find((entry) => entry.what === name.id)?.people ?? 0,
      left: unitsLeft(left, name.id),
    });
  }
  return rows.slice(0, ROWS_SHOWN);
}
