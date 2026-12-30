import { AdminShell, DemoStock } from "@/features/admin";

export const metadata = { title: "Owner Panel Demo: Stock — Sang Logium", robots: { index: false } };

export default function DemoStockPage() {
  return (
    <AdminShell title="Stock" demo>
      <DemoStock />
    </AdminShell>
  );
}
