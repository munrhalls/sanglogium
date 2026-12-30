"use server";

import { getCheckoutSession } from "@/features/checkout/server";
import { basketFault, goodsOf } from "@/features/checkout/core/rules/goods";
import { redirect } from "next/navigation";

export async function initCheckoutSessionAction(items: Array<{ productId: string; quantity: number }>) {
  const fault = basketFault(items);
  if (fault) redirect(`/basket?error=${fault}`);
  const session = await getCheckoutSession();

  if (goodsOf(session.basket ?? []) !== goodsOf(items)) {
    session.shippingCode = undefined;
    session.shippingCost = undefined;
    session.shippingMethodName = undefined;
    session.shippingCarrier = undefined;
    session.shippingEstimatedDays = undefined;
    session.shippingFor = undefined;
  }

  // Save items directly to the secure iron-session cookie
  session.basket = items;
  await session.save();

  // Transition to the next page
  redirect("/checkout/address");
}
