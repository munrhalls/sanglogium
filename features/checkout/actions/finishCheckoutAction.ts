"use server";

import { checkoutKey } from "@/features/checkout/core/rules/checkoutKey";
import { getCheckoutSession } from "@/features/checkout/server";

// A receipt can arrive after this same session started another basket or edited its address.
// Retire the paid order without discarding changes made since Pay.
export async function finishCheckoutAction(orderId: string) {
  const session = await getCheckoutSession();
  // Only this session's open order: a repeat, an old receipt or a made-up id changes nothing.
  if (!orderId || session.orderId !== orderId) return false;

  session.completedOrderId = orderId;
  delete session.orderId;
  if (session.orderRequestKey && session.orderTotal && session.basket?.length &&
      session.orderRequestKey === await checkoutKey(session, session.orderTotal)) {
    session.basket = [];
  }
  const completed = { requestKey: session.orderRequestKey, idemKey: session.orderIdemKey };
  delete session.orderIdemKey;
  delete session.orderRequestKey;
  delete session.orderTotal;
  await session.save();
  return completed;
}
