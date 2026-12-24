import type { Ports } from "@/features/checkout/core/ports";
import { syncOrder } from "@/features/checkout/commands/syncOrder";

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
  let status: string | null = null;
  try {
    status = (await ports.bank.cancelPayment(pi, "cancel-" + order.id)).status;
  } catch {
    status = null;
  }
  if (status !== "canceled") {
    try {
      status = (await ports.bank.readPayment(pi)).status;
    } catch {
      return "held";
    }
  }
  if (status === "canceled") {
    await ports.store.markExpired(order.id, now, pi);
    return "expired";
  }
  if (status === "succeeded") {
    await syncOrder(ports, pi);
    return "paid";
  }
  return "held";
}
