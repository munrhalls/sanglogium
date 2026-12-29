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

  if (payment.status === "processing") return { kind: "processing" };
  if (payment.status === "requires_payment_method") return { kind: "declined" };
  if (payment.status === "canceled") return { kind: "canceled" };
  if (payment.status !== "succeeded") return { kind: "unexpected" };

  const parsed = payment.metadata.lines.split(",").map((part) => {
    const [offerId, qty, unitGrosz] = part.split(":");
    return { offerId, qty: Number(qty), unitGrosz: Number(unitGrosz) };
  });
  // A catalog that is down costs the titles, never the receipt.
  const titles = new Map<string, string>();
  try {
    for (const p of await ports.catalog.prices(parsed.map((l) => l.offerId))) titles.set(p.id, p.title);
  } catch (error) {
    console.error("receipt titles", error);
  }
  const ship = payment.metadata.ship;
  const colon = ship.lastIndexOf(":");

  return {
    kind: "succeeded",
    receipt: {
      testMode: payment.testMode,
      orderId,
      lines: parsed.map((l) => ({ ...l, title: titles.get(l.offerId) ?? l.offerId })),
      shipMethod: ship.slice(0, colon),
      shipGrosz: Number(ship.slice(colon + 1)),
      totalGrosz: payment.amount,
      name: payment.shipping?.name ?? "",
      phone: payment.shipping?.phone ?? "",
      email: payment.receiptEmail ?? "",
      shipTo: JSON.parse(payment.metadata.ship_to),
    },
  };
}
