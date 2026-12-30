import type { Ports } from "@/features/checkout/core/ports";
import { syncOrder } from "@/features/checkout/commands/syncOrder";
import { matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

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
    const canceled = await ports.bank.cancelPayment(pi, "cancel-" + order.id);
    if (!matchesOrder(canceled, order)) return "held";
    status = canceled.status;
  } catch {
    status = null;
  }
  if (status !== "canceled") {
    try {
      const read = await ports.bank.readPayment(pi);
      if (!matchesOrder(read, order)) return "held";
      status = read.status;
    } catch {
      return "held";
    }
  }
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
