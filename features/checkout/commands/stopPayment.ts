import type { Bank } from "@/features/checkout/core/ports";
import type { OrderView, Payment } from "@/features/checkout/core/types/order";
import { matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

// Cancels an order's payment and answers its state at the bank. Null: the bank gave no answer, or named
// another order. The payment may then still succeed, so the order must keep its units.
export async function stopPayment(
  bank: Pick<Bank, "cancelPayment" | "readPayment">,
  order: OrderView,
  paymentId: string,
  onFault: (step: "cancel" | "read", error: unknown) => void = () => {}
): Promise<Payment["status"] | null> {
  try {
    const canceled = await bank.cancelPayment(paymentId, "cancel-" + order.id);
    if (!matchesOrder(canceled, order)) return null;
    if (canceled.status === "canceled") return "canceled";
  } catch (error) {
    onFault("cancel", error);
  }
  // Not canceled, or no answer: only a fresh read tells what the payment is now.
  try {
    const payment = await bank.readPayment(paymentId);
    return matchesOrder(payment, order) ? payment.status : null;
  } catch (error) {
    onFault("read", error);
    return null;
  }
}
