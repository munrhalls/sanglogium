import { AdminShell, DemoOrders, demoOrders } from "@/features/admin";

export const dynamic = "force-dynamic"; // the made-up dates are counted back from now
export const metadata = { title: "Owner Panel Demo: Orders — Sang Logium", robots: { index: false } };

export default function DemoManager() {
  return (
    <AdminShell title="Orders" demo>
      <DemoOrders orders={demoOrders(Date.now())} />
    </AdminShell>
  );
}
