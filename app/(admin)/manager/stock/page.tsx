import { AdminShell, StockBoard } from "@/features/admin";
import { getStock, requireOwner } from "@/features/admin/server";

export default async function Stock() {
  await requireOwner();
  const rows = await getStock();
  return (
    <AdminShell title="Stock">
      <StockBoard rows={rows} />
    </AdminShell>
  );
}
