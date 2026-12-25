import type { AnalyticsReport } from "@/features/analytics/core/types/analyticsTypes";
import type { ReportPorts } from "@/features/analytics/core/ports";
import { LONGEST_DAYS } from "@/features/analytics/core/definitions/analyticsDefinitions";
import { buildReport } from "@/features/analytics/core/rules/buildReport";
import { shopDay } from "@/features/analytics/core/rules/shopDay";

// null means the sales could not be read; the page says so.
export async function getReport(ports: ReportPorts): Promise<AnalyticsReport | null> {
  const now = ports.clock.now();
  const today = shopDay(now);

  async function orNull<T>(what: string, work: Promise<T>): Promise<T | null> {
    try {
      return await work;
    } catch (error) {
      console.error(`analytics: ${what} unreadable`, error);
      return null;
    }
  }

  const [sales, visits] = await Promise.all([
    orNull("sales", ports.sales.read(now - (LONGEST_DAYS + 1) * 86_400_000)),
    orNull("visits", ports.visits.read(today)),
  ]);
  if (sales === null) return null;

  const slugs = [
    ...new Set((visits?.tops ?? []).flatMap((top) => top.products.map((product) => product.what))),
  ];
  const names =
    visits === null || slugs.length === 0
      ? []
      : await orNull("product names", ports.products.bySlug(slugs));

  return buildReport({ today, sales, visits, names });
}
