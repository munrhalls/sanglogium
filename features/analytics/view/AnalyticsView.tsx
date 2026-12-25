import type { AnalyticsReport } from "@/features/analytics/core/types/analyticsTypes";
import { OwnVisitsOff } from "@/features/analytics/ui/OwnVisitsOff";
import { PeriodSwitch } from "@/features/analytics/ui/PeriodSwitch";
import { PlainTable } from "@/features/analytics/ui/PlainTable";
import PeriodView from "@/features/analytics/view/PeriodView";
import { formatPrice } from "@/platform/utils/price";

const count = (x: number) => x.toLocaleString("en-US");

export default function AnalyticsView({ report }: { report: AnalyticsReport | null }) {
  const visitorsCounted = Boolean(report?.periods[0]?.visits);
  return (
    <div className="max-w-5xl p-4 sm:p-6">
      <OwnVisitsOff />
      <h1 className="text-2xl font-bold">Analytics</h1>
      {report === null ? (
        <p className="mt-4">The sales records could not be read just now. Reload the page to try again.</p>
      ) : (
        <>
          <PlainTable
            head={["Day", "Sales", "Orders", "Visitors"]}
            rows={[
              {
                key: "today",
                cells: [
                  "Today so far",
                  formatPrice(report.today.salesGrosz),
                  count(report.today.orders),
                  visitorsCounted ? count(report.today.visitors) : "–",
                ],
              },
              {
                key: "yesterday",
                cells: [
                  "Yesterday",
                  formatPrice(report.yesterday.salesGrosz),
                  count(report.yesterday.orders),
                  visitorsCounted ? count(report.yesterday.visitors) : "–",
                ],
              },
            ]}
            empty=""
          />
          <PeriodSwitch
            start={30}
            panels={report.periods.map((p) => ({
              days: p.days,
              content: <PeriodView period={p} countingSince={report.countingSince} />,
            }))}
          />
          <p className="mt-10 text-sm opacity-70">
            {"Days follow Polish time and include today so far. Sales include shipping and are counted before Stripe's fees. A visitor is one device on one day, counted without cookies. Bots are left out, and so is this browser from now on. To see a visit of your own counted, use a private window."}
          </p>
        </>
      )}
    </div>
  );
}
