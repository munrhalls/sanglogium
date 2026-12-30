import { AdminShell } from "@/features/admin";
import { getAnalyticsReport, requireOwner } from "@/features/admin/server";
import { AnalyticsView } from "@/features/analytics/server";

export default async function Analytics() {
  await requireOwner();
  const report = await getAnalyticsReport();
  return (
    <AdminShell title="Analytics">
      <AnalyticsView report={report} />
    </AdminShell>
  );
}
