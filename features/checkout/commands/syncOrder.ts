import type { Ports } from "@/features/checkout/core/ports";
import { matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

export async function syncOrder(ports: Ports, paymentId: string): Promise<void> {
  const p = await ports.bank.readPayment(paymentId);
  const orderId = p.metadata.order_id;
  if (!orderId) return;
  const order =
    (await ports.store.orderByPi(p.id)) ?? (await ports.store.orderView(orderId));
  if (!order) throw new Error("no order for payment " + p.id);
  if (p.id !== paymentId || !matchesOrder(p, order)) throw new Error("payment and order disagree " + p.id);
  const now = ports.clock.now();
  if (p.status === "succeeded") {
    if (p.currency !== "pln") throw new Error("payment " + p.id + " is not PLN");
    if (!p.charge) throw new Error("payment " + p.id + " has no charge");
    // A prior interruption may have left the order without a payment ID.
    // Claim it conditionally so a concurrent retry cannot attach a different one.
    if (order.stripePi === null && !(await ports.store.attachPi(order.id, p.id))) {
      throw new Error("could not attach payment " + p.id);
    }
    await ports.store.markPaid(order.id, p.charge.id, p.charge.amount, now);
    for (const move of await ports.bank.moneyMoves(p.id)) {
      await ports.store.recordMoney(order.id, move.kind, move.amount, move.stripeId, move.at * 1000);
    }
  } else if (p.status === "canceled") {
    await ports.store.markExpired(order.id, now, p.id);
  }
}
