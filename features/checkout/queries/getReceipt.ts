import { readPaymentCopy } from "@/features/checkout/core/rules/paymentCopy";
import { hasMatchingCharge } from "@/features/checkout/core/rules/paymentMatch";
import type { Bank, Catalog, CheckoutSessions } from "@/features/checkout/core/ports";
import type { ReceiptResult } from "@/features/checkout/core/types/checkoutTypes";
import type { Payment } from "@/features/checkout/core/types/order";

// The success page's answer. Reads Stripe and Sanity only, never the database.
export async function getReceipt(
  ports: { sessions: CheckoutSessions; bank: Bank; catalog: Catalog },
  paymentIntentId: string | undefined
): Promise<ReceiptResult> {
  if (!paymentIntentId) return { kind: "verificationFailed" };

  const session = await ports.sessions.getCheckoutSession();
  if (!session.orderId && !session.completedOrderId) return { kind: "verificationFailed" };
  let payment: Payment;
  try {
    payment = await ports.bank.readPayment(paymentIntentId);
  } catch {
    return { kind: "unexpected" };
  }

  // Only the buyer whose session holds the order sees it.
  const orderId = payment.metadata.order_id;
  if (!orderId || (orderId !== session.orderId && orderId !== session.completedOrderId)) {
    return { kind: "verificationFailed" };
  }
  // The bank payment must be the one saved for this order at Pay, when one was saved.
  const savedPaymentId = orderId === session.orderId ? session.orderPaymentId : session.completedPaymentId;
  if (payment.id !== paymentIntentId || (savedPaymentId && payment.id !== savedPaymentId)) {
    return { kind: "verificationFailed" };
  }

  if (payment.status === "processing" || payment.status === "requires_capture") return { kind: "processing" };
  if (payment.status === "requires_payment_method") return { kind: "declined" };
  if (payment.status === "canceled") return { kind: "canceled" };
  if (payment.status !== "succeeded") return { kind: "unexpected" };

  const copy = readPaymentCopy(payment.metadata);
  // The total the session approved for this order, when one was saved, must be the amount the bank took.
  const approved = orderId === session.orderId ? session.orderTotal : session.completedOrderTotal;
  if (!copy || !hasMatchingCharge(payment, copy.total)) return { kind: "unexpected" };
  if (approved !== undefined && approved !== payment.amount) return { kind: "unexpected" };
  // A catalog that is down costs the titles, never the receipt.
  const titles = new Map<string, string>();
  try {
    for (const p of await ports.catalog.prices(copy.lines.map((l) => l.offerId))) titles.set(p.id, p.title);
  } catch (error) {
    console.error("receipt titles", error);
  }

  return {
    kind: "succeeded",
    receipt: {
      testMode: payment.testMode,
      orderId,
      lines: copy.lines.map((l) => ({ ...l, title: titles.get(l.offerId) ?? l.offerId })),
      shipMethod: copy.shipMethod,
      shipGrosz: copy.shipGrosz,
      totalGrosz: payment.amount,
      name: payment.shipping?.name ?? "",
      phone: payment.shipping?.phone ?? "",
      email: payment.receiptEmail ?? "",
      shipTo: copy.shipTo,
    },
  };
}
