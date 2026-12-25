import Link from "next/link";
import { requireOwner, getAnalyticsReport } from "@/features/admin/server";
import { AnalyticsView } from "@/features/analytics/server";

export default async function Analytics() {
  await requireOwner();
  const report = await getAnalyticsReport();
  return (
    <>
      {/* Not `metadata`: a stranger's "page not found" must not carry this title. */}
      <title>Analytics</title>
      <p className="px-4 pt-4 sm:px-6 sm:pt-6">
        <Link className="underline" href="/manager">
          Admin
        </Link>
      </p>
      <AnalyticsView report={report} />
    </>
  );
}
