import Link from "next/link";
import { requireOwner, getPaymentsWithoutOrder, getPaidOrders } from "@/features/admin/server";
import { PaymentsWithoutOrderTable, PaidOrdersTable, AddUnitsForm } from "@/features/admin";

export default async function Manager() {
  await requireOwner();
  const [payments, orders] = await Promise.all([getPaymentsWithoutOrder(), getPaidOrders()]);
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <p className="mt-2">
        <Link className="underline" href="/manager/analytics">
          Analytics
        </Link>
      </p>
      <h2 className="mt-6 text-lg font-semibold">Paid orders (last 30 days)</h2>
      <PaidOrdersTable orders={orders} />
      <h2 className="mt-6 text-lg font-semibold">Payments to review (last 30 days)</h2>
      <p className="mt-1 text-sm text-gray-600">Stripe marked these payments succeeded, but no paid order matches them. Check settlement and refunds before taking action. Don&apos;t charge again.</p>
      <PaymentsWithoutOrderTable payments={payments} />
      <h2 className="mt-6 text-lg font-semibold">Add units</h2>
      <AddUnitsForm />
    </div>
  );
}
