import type { PaidOrder } from "@/features/checkout";

// What the shop still has of the order's money.
export const moneyKept = (order: PaidOrder): number => order.totalGrosz - order.refundedGrosz - order.disputedGrosz;

// toSend: the longest waiting first. returned: never sent, and all its money went back. sent: the latest parcel first.
export function groupOrders(orders: PaidOrder[]) {
  const unsent = orders.filter((order) => !order.sent);
  return {
    toSend: unsent.filter((order) => moneyKept(order) > 0).sort((a, b) => a.paidAt - b.paidAt),
    returned: unsent.filter((order) => moneyKept(order) <= 0),
    sent: orders.filter((order) => order.sent).sort((a, b) => (b.sent?.at ?? 0) - (a.sent?.at ?? 0)),
  };
}
