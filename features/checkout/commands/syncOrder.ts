import type { Ports } from "@/features/checkout/core/ports";
import { hasMatchingCharge, matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

// True only when this call recorded the payment as paid; false when the bank no longer shows success.
export async function syncOrder(ports: Ports, paymentId: string): Promise<boolean> {
  const p = await ports.bank.readPayment(paymentId);
  const orderId = p.metadata.order_id;
  if (!orderId) return false;
  const order =
    (await ports.store.orderByPi(p.id)) ?? (await ports.store.orderView(orderId));
  if (!order) throw new Error("no order for payment " + p.id);
  if (p.id !== paymentId || !matchesOrder(p, order)) throw new Error("payment and order disagree " + p.id);
  const now = ports.clock.now();
  if (p.status === "succeeded") {
    if (!hasMatchingCharge(p, order.totalGrosz)) throw new Error("charge does not match order " + p.id);
    // A prior interruption may have left the order without a payment ID.
    // Claim it conditionally so a concurrent retry cannot attach a different one.
    if (order.stripePi === null && !(await ports.store.attachPi(order.id, p.id))) {
      throw new Error("could not attach payment " + p.id);
    }
    await ports.store.markPaid(order.id, p.charge.id, p.charge.amount, now);
    const moves = await ports.bank.moneyMoves(p.id);
    if (moves.some((move) => move.paymentId !== p.id)) throw new Error("money move names another payment " + p.id);
    for (const move of moves) {
      await ports.store.recordMoney(order.id, move.kind, move.amount, move.stripeId, move.at * 1000);
    }
    return true;
  }
  if (p.status === "canceled") {
    await ports.store.markExpired(order.id, now, p.id);
  }
  return false;
}
