import type { Store } from "@/features/checkout/core/ports";
import type { PaidOrder } from "@/features/checkout/core/types/order";

// markPaid answers "paid" once per order, however often Stripe repeats itself, so the buyer gets one email.
// The money is already recorded by then: an email that fails is logged and never fails the payment.
export function withPaidEmail(tellBuyer: (order: PaidOrder) => Promise<void>, store: Store): Store {
  return {
    ...store,
    async markPaid(orderId, chargeId, amount, at) {
      const answer = await store.markPaid(orderId, chargeId, amount, at);
      if (answer === "paid") {
        try {
          const [order] = await store.ordersById([orderId]);
          if (order) await tellBuyer(order);
        } catch (error) {
          console.error("order email", orderId, error);
        }
      }
      return answer;
    },
  };
}
