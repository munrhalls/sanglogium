import { AdminShell } from "@/features/admin";
import { AnalyticsView, demoReport } from "@/features/analytics/server";

export const dynamic = "force-dynamic"; // the made-up dates are counted back from now
export const metadata = { robots: { index: false } };

export default function DemoAnalytics() {
  return (
    <AdminShell title="Analytics" demo>
      <AnalyticsView report={demoReport()} demo />
    </AdminShell>
  );
}
