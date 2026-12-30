"use server";

import { redirect } from "next/navigation";
import type { Address } from "@/features/address";
import { getCheckoutSession } from "@/features/checkout/server";
import { readCheckoutAddress } from "@/features/checkout/core/rules/address";
import { isEmail } from "@/features/checkout/core/rules/email";

// Saves the address and the email and goes on to shipping. A refusal is returned, not thrown: a production
// build replaces a thrown error's text.
export async function saveAddressAction(
  address: Address,
  email: string
): Promise<{ field: keyof Address | "email"; message: string }> {
  const session = await getCheckoutSession();

  // Guard: Ensure basket exists
  if (!session.basket || session.basket.length === 0) {
    console.log("[SAVE ADDRESS] No basket in session, redirecting to basket");
    redirect("/basket");
  }

  if (!isEmail(email)) return { field: "email", message: "Email must look like name@example.com." };
  const reading = readCheckoutAddress(address);
  if (!reading.ok) return { field: reading.field, message: reading.message };

  session.address = reading.address;
  session.email = email;

  // Cascade invalidation: the shipping choice was quoted for the old address
  session.shippingCode = undefined;
  session.shippingCost = undefined;
  session.shippingMethodName = undefined;
  session.shippingCarrier = undefined;
  session.shippingEstimatedDays = undefined;
  session.shippingFor = undefined;

  await session.save();

  redirect("/checkout/shipping");
}
