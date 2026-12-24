"use server";

import { getCheckoutSession, getShippingRates } from "@/features/checkout/server";
import { goodsOf } from "@/features/checkout/core/rules/goods";
import { isOffered } from "@/features/checkout/core/rules/shippingRate";
import { redirect } from "next/navigation";

export async function saveShippingAction(
  shippingCode: string,
  priceInCents: number,
  shippingMethodName?: string,
  shippingCarrier?: string,
  shippingEstimatedDays?: number
) {
  const session = await getCheckoutSession();

  // Guard: Ensure basket and address exist
  if (!session.basket || session.basket.length === 0) {
    console.log("[SAVE SHIPPING] No basket in session, redirecting to basket");
    redirect("/basket");
  }

  if (!session.address) {
    console.log("[SAVE SHIPPING] No address in session, redirecting to address");
    redirect("/checkout/address");
  }

  // Validate priceInCents is a positive integer
  if (!Number.isInteger(priceInCents) || priceInCents < 1) {
    throw new Error("Invalid shipping price");
  }

  // The browser's choice counts only if the carrier offers it now, for these goods and this address.
  const rates = await getShippingRates({ basket: session.basket, address: session.address });
  if (rates.kind === "error") throw new Error(rates.error);
  if (!isOffered(rates.shippingOptions, shippingCode, priceInCents)) {
    throw new Error("Invalid shipping price");
  }

  // Save shipping details to session
  session.shippingCode = shippingCode;
  session.shippingCost = priceInCents;
  session.shippingMethodName = shippingMethodName;
  session.shippingCarrier = shippingCarrier;
  session.shippingEstimatedDays = shippingEstimatedDays;
  session.shippingFor = goodsOf(session.basket);

  await session.save();

  // Redirect to payment
  redirect("/checkout/payment");
}
