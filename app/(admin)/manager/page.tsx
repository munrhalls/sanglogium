import { AdminShell, OrdersBoard, PaymentsWithoutOrder } from "@/features/admin";
import { getOrders, getPaymentsWithoutOrder, requireOwner } from "@/features/admin/server";

export default async function Manager() {
  await requireOwner();
  // Payments first: this may confirm a late one, and its order then joins the list below.
  const payments = await getPaymentsWithoutOrder();
  const orders = await getOrders();
  return (
    <AdminShell title="Orders">
      <PaymentsWithoutOrder payments={payments} />
      <OrdersBoard orders={orders} />
    </AdminShell>
  );
}
