import type { Ports } from "@/features/checkout/core/ports";
import { syncOrder } from "@/features/checkout/commands/syncOrder";

const SYNCED_TYPES = new Set([
  "payment_intent.succeeded",
  "payment_intent.canceled",
  "charge.refunded",
  "charge.refund.updated",
  "charge.dispute.funds_withdrawn",
  "charge.dispute.funds_reinstated",
]);

export async function handleStripeEvent(
  ports: Ports,
  rawBody: string,
  signature: string
): Promise<200 | 400 | 500> {
  let event: { type: string; paymentId: string };
  try {
    event = await ports.bank.readEvent(rawBody, signature);
  } catch {
    return 400;
  }
  if (!SYNCED_TYPES.has(event.type)) return 200;
  try {
    await syncOrder(ports, event.paymentId);
    return 200;
  } catch (error) {
    console.error("stripe event", event.type, event.paymentId, error);
    return 500;
  }
}
