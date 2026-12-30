"use server";

import { checkoutKey } from "@/features/checkout/core/rules/checkoutKey";
import { getCheckoutSession } from "@/features/checkout/server";

// A receipt can arrive after this same session started another basket or edited its address.
// Retire the paid order without discarding changes made since Pay.
export async function finishCheckoutAction(orderId: string) {
  const session = await getCheckoutSession();
  // Only this session's open order: a repeat, an old receipt or a made-up id changes nothing.
  if (!orderId || session.orderId !== orderId) {
    // The cookie can reach the browser even when the action response was lost.
    // Retry key cleanup only. A replay must never clear a later basket.
    if (!session.orderId && orderId && session.completedOrderId === orderId && session.completedRetry) {
      return { ...session.completedRetry, clearBasket: false };
    }
    return false;
  }

  session.completedOrderId = orderId;
  session.completedPaymentId = session.orderPaymentId;
  session.completedOrderTotal = session.orderTotal;
  delete session.orderPaymentId;
  delete session.orderId;
  const clearBasket = Boolean(session.orderRequestKey && session.orderTotal && session.basket?.length &&
    session.orderRequestKey === await checkoutKey(session, session.orderTotal));
  if (clearBasket) session.basket = [];
  session.completedRetry = session.orderRequestKey && session.orderIdemKey
    ? { requestKey: session.orderRequestKey, idemKey: session.orderIdemKey }
    : undefined;
  const completed = { requestKey: session.orderRequestKey, idemKey: session.orderIdemKey };
  delete session.orderIdemKey;
  delete session.orderRequestKey;
  delete session.orderTotal;
  await session.save();
  return { ...completed, clearBasket };
}
