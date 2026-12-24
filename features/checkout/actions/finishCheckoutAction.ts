"use server";

import { getCheckoutSession } from "@/features/checkout/server";

// After a paid order: forget it as the open one and empty the basket. It reaches neither
// the database nor Stripe. True when it did, so the browser empties its basket too.
export async function finishCheckoutAction(orderId: string) {
  const session = await getCheckoutSession();
  // Only this session's open order: a repeat, an old receipt or a made-up id changes nothing.
  if (!orderId || session.orderId !== orderId) return false;

  session.completedOrderId = orderId;
  delete session.orderId;
  session.basket = [];
  await session.save();
  return true;
}
