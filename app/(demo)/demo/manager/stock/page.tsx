import { AdminShell, DemoStock } from "@/features/admin";

export const metadata = { robots: { index: false } };

export default function DemoStockPage() {
  return (
    <AdminShell title="Stock" demo>
      <DemoStock />
    </AdminShell>
  );
}
