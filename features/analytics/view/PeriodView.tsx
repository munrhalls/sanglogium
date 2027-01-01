import { DIRECT } from "@/features/analytics/core/definitions/analyticsDefinitions";
import type { PeriodReport, Step } from "@/features/analytics/core/types/analyticsTypes";
import { DayBars } from "@/features/analytics/ui/DayBars";
import { PlainTable } from "@/features/analytics/ui/PlainTable";
import { formatPrice } from "@/platform/utils/price";
import { productPath } from "@/platform/utils/productPath";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (day: string) => dayFormat.format(Date.parse(`${day}T12:00:00Z`));
const count = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string, many: string) => `${count(x)} ${x === 1 ? one : many}`;
const leftText = (left: number | null) => (left === null ? "–" : left === 0 ? "0, sold out" : count(left));
const STEP_LABEL: Record<Step["did"], string> = {
  visit: "Visited",
  product: "Looked at a product",
  basket: "Put something in the basket",
  checkout: "Started checkout",
  paid: "Paid orders",
};

export default function PeriodView({ period, countingSince }: { period: PeriodReport; countingSince: string | null }) {
  const n = period.days;
  const visits = period.visits;
  const before = period.before;
  const paid = visits?.steps.find((s) => s.did === "paid")?.people ?? 0;
  const firstDay = period.perDay[0]?.day;

  return (
    <>
      <dl className="mt-6 grid grid-cols-2 gap-6 lg:grid-cols-4">
        <div className="col-span-2 lg:col-span-1">
          <dt className="text-sm opacity-70">Sales</dt>
          <dd className="text-2xl font-bold tabular-nums">{formatPrice(period.salesGrosz)}</dd>
          <dd className="text-sm opacity-70">
            {`${formatPrice(before.salesGrosz)} in the ${n} days before`}
            {period.refundedGrosz > 0 && ` · ${formatPrice(period.refundedGrosz)} went back to buyers`}
            {period.refundedGrosz < 0 && ` · ${formatPrice(-period.refundedGrosz)} came back from buyers`}
          </dd>
        </div>
        <div>
          <dt className="text-sm opacity-70">Orders</dt>
          <dd className="text-2xl font-bold tabular-nums">{count(period.orders)}</dd>
          <dd className="text-sm opacity-70">
            {`${count(before.orders)} in the ${n} days before`}
            {period.averageOrderGrosz !== null && ` · ${formatPrice(period.averageOrderGrosz)} on average`}
          </dd>
        </div>
        <div>
          <dt className="text-sm opacity-70">Visitors</dt>
          <dd className="text-2xl font-bold tabular-nums">{visits ? count(visits.visitors) : "–"}</dd>
          <dd className="text-sm opacity-70">
            {before.visitors !== null
              ? `${count(before.visitors)} in the ${n} days before`
              : `not counted in the ${n} days before`}
          </dd>
        </div>
        <div>
          <dt className="text-sm opacity-70">Orders per 100 visitors</dt>
          <dd className="text-2xl font-bold tabular-nums">
            {visits && visits.visitors > 0 ? ((paid / visits.visitors) * 100).toFixed(1) : "–"}
          </dd>
        </div>
      </dl>

      <DayBars
        title="Sales per day"
        bars={period.perDay.map((d) => ({
          day: d.day,
          value: d.salesGrosz,
          text: `${dayLabel(d.day)}: ${formatPrice(d.salesGrosz)}, ${plural(d.orders, "order", "orders")}`,
        }))}
      />
      {visits !== null && (
        <DayBars
          title="Visitors per day"
          bars={period.perDay.map((d) => ({
            day: d.day,
            value: d.visitors,
            text: `${dayLabel(d.day)}: ${plural(d.visitors, "visitor", "visitors")}`,
          }))}
        />
      )}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Best sellers</h2>
        <PlainTable
          head={["Product", "Sold", "Money", "Left"]}
          rows={period.sold.map((s) => ({
            key: s.productId,
            cells: [s.title, count(s.units), formatPrice(s.grosz), leftText(s.left)],
          }))}
          empty={`Nothing sold in these ${n} days.`}
        />
      </section>

      {visits === null ? (
        <p className="mt-10">Visitor numbers cannot be read right now. Sales above are complete.</p>
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-lg font-semibold">From visit to order</h2>
            {countingSince === null ? (
              <p className="mt-2 text-sm">No visitor counted yet.</p>
            ) : (
              <>
                <PlainTable
                  head={["Step", "People", "Of all visitors"]}
                  rows={visits.steps.map((s) => ({
                    key: s.did,
                    cells: [
                      STEP_LABEL[s.did],
                      count(s.people),
                      visits.visitors === 0 ? "–" : `${Math.round((s.people / visits.visitors) * 100)}%`,
                    ],
                  }))}
                  empty="No visitor counted yet."
                />
                {firstDay !== undefined && countingSince > firstDay && (
                  <p className="mt-2 text-sm">Counting began on {dayLabel(countingSince)}.</p>
                )}
              </>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold">Where visitors come from</h2>
            <PlainTable
              head={["Source", "Visitors", "Orders", "Sales"]}
              rows={visits.sources.map((s) => ({
                key: s.source,
                cells: [
                  s.source === DIRECT ? "direct (typed in, or from an app or e-mail)" : s.source,
                  count(s.visitors),
                  count(s.orders),
                  formatPrice(s.salesGrosz),
                ],
              }))}
              empty="No visitor counted yet."
            />
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold">Looked at, not bought</h2>
            {visits.looked === null ? (
              <p className="mt-2 text-sm">The product names could not be read just now.</p>
            ) : (
              <PlainTable
                head={["Product", "Looked", "In basket", "Left"]}
                rows={visits.looked.map((r) => ({
                  key: r.slug,
                  cells: [
                    <a key="name" className="underline" href={productPath(r.slug)}>
                      {r.name}
                    </a>,
                    count(r.people),
                    count(r.baskets),
                    leftText(r.left),
                  ],
                }))}
                empty="No product was looked at without being bought."
              />
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold">Searched for, not found</h2>
            <PlainTable
              head={["Words", "People"]}
              rows={visits.missedSearches.map((m) => ({
                key: m.what,
                cells: [m.what, count(m.people)],
              }))}
              empty="Every search found something."
            />
          </section>
        </>
      )}
    </>
  );
}
