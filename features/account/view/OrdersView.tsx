import Link from "next/link";
import { orderDate } from "@/features/account/core/rules/orderDate";
import { formatPrice } from "@/platform/utils/price";
import type { UserOrderSummary } from "@/features/account/core/types/accountTypes";

export default function OrdersView({
  orders,
  email,
}: {
  orders: UserOrderSummary[];
  email: string;
}) {
  return (
    <div className="p-6">
      <h1 className="type-section-hed mb-4">My Orders</h1>
      <p className="mb-4">Orders for {email}</p>

      {orders.length === 0 ? (
        <p className="text-text-secondary">No orders yet.</p>
      ) : (
        <ul className="space-y-4">
          {orders.map((order) => (
            <li
              key={order.orderNumber}
              className="border border-border-secondary rounded"
            >
              <Link
                href={`/account/orders/${order.orderNumber}`}
                className="block p-4 hover:bg-surface-elevated"
              >
                <div className="flex justify-between items-center">
                  <span className="font-semibold">{order.orderNumber}</span>
                  <span className="text-sm text-text-secondary capitalize">
                    {order.status}
                  </span>
                </div>
                <div className="text-sm text-text-secondary">
                  {orderDate(order.dates.orderedAt)}
                </div>
                <div className="text-sm font-medium">
                  {formatPrice(order.pricing.total)}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link href="/" className="mt-4 inline-block text-text-accent underline hover:text-text-primary">
        Continue shopping
      </Link>
    </div>
  );
}
