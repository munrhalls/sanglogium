"use server";

import { getCheckoutSession } from "@/features/checkout/server";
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

  const offers = session.shippingOffers;
  const offered = Array.isArray(offers) && offers.some((offer) => offer.rateId === shippingCode && offer.priceInCents === priceInCents);
  if (!offered) {
    throw new Error("Invalid shipping price");
  }

  // Save shipping details to session
  session.shippingCode = shippingCode;
  session.shippingCost = priceInCents;
  session.shippingMethodName = shippingMethodName;
  session.shippingCarrier = shippingCarrier;
  session.shippingEstimatedDays = shippingEstimatedDays;

  await session.save();

  // Redirect to payment
  redirect("/checkout/payment");
}
