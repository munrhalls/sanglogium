import type { OrderView, Payment } from "@/features/checkout/core/types/order";

export function matchesOrder(payment: Payment, order: OrderView): boolean {
  return payment.metadata.order_id === order.id &&
    (order.stripePi === null || order.stripePi === payment.id);
}
