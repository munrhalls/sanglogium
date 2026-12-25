"use server";

import { redirect } from "next/navigation";
import { getCheckoutSession, getShippingRates } from "@/features/checkout/server";
import { goodsOf } from "@/features/checkout/core/rules/goods";
import { findOffered } from "@/features/checkout/core/rules/shippingRate";

// Saves the chosen service and goes on to payment. A refusal is returned, not thrown: a production build
// replaces a thrown error's text.
export async function saveShippingAction(rateId: string, shownGrosz: number): Promise<{ error: string }> {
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

  // The browser's choice counts only if the carrier offers it now, at the price shown, for these goods and
  // this address. Everything saved about it is the carrier's answer.
  const rates = await getShippingRates({ basket: session.basket, address: session.address });
  if (rates.kind === "error") return { error: rates.error };
  const chosen = findOffered(rates.shippingOptions, rateId, shownGrosz);
  if (!chosen) return { error: "This service or its price has just changed. Please choose again." };

  session.shippingCode = chosen.rateId;
  session.shippingCost = shownGrosz;
  session.shippingMethodName = chosen.servicelevel.name;
  session.shippingCarrier = chosen.provider;
  session.shippingEstimatedDays = chosen.estimatedDays;
  session.shippingFor = goodsOf(session.basket);

  await session.save();

  redirect("/checkout/payment");
}
