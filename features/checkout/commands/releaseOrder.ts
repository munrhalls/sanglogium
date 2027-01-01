import type { Ports } from "@/features/checkout/core/ports";
import { syncOrder } from "@/features/checkout/commands/syncOrder";
import { stopPayment } from "@/features/checkout/commands/stopPayment";

export async function releaseOrder(
  ports: Ports,
  orderId: string
): Promise<"expired" | "paid" | "held"> {
  let order = await ports.store.orderView(orderId);
  if (!order) throw new Error("no order " + orderId);
  if (order.state === "paid") return "paid";
  if (order.state === "expired") return "expired";
  const now = ports.clock.now();
  let pi = order.stripePi;
  if (!pi) {
    if (await ports.store.markExpired(order.id, now, null)) return "expired";
    // False: a retried Pay saved a payment meanwhile. Read the order again.
    order = await ports.store.orderView(orderId);
    if (!order) throw new Error("no order " + orderId);
    if (order.state === "paid") return "paid";
    if (order.state === "expired") return "expired";
    pi = order.stripePi;
    if (!pi) return "held";
  }
  const status = await stopPayment(ports.bank, order, pi);
  if (status === "canceled") {
    if (await ports.store.markExpired(order.id, now, pi)) return "expired";
    // False: a Pay saved a payment meanwhile. Report what the order is now.
    const current = await ports.store.orderView(orderId);
    if (current?.state === "paid") return "paid";
    if (current?.state === "expired") return "expired";
    return "held";
  }
  if (status === "succeeded") {
    return (await syncOrder(ports, pi)) ? "paid" : "held";
  }
  return "held";
}
