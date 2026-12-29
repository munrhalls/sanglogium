import type { OrderView, Payment } from "@/features/checkout/core/types/order";

export function matchesOrder(payment: Payment, order: OrderView): boolean {
  return payment.metadata.order_id === order.id &&
    (order.stripePi === null || order.stripePi === payment.id);
}

export function hasMatchingCharge(payment: Payment, total: number): payment is Payment & {
  charge: NonNullable<Payment["charge"]>;
} {
  return payment.status === "succeeded" && payment.currency === "pln" &&
    Number.isSafeInteger(total) && total > 0 && payment.amount === total &&
    Boolean(payment.charge?.id) && payment.charge?.amount === total;
}
