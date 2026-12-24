"use server";

import { getCheckoutSession } from "@/features/checkout/server";
import { redirect } from "next/navigation";
import type { Address } from "@/features/address";
import { logEvent } from "@/platform/utils/eventLogger";
import { generateCheckoutSessionId } from "@/features/checkout/core/rules/checkoutSessionId";
import { isEmail } from "@/features/checkout/core/rules/email";
import { checkAddress } from "@/features/address/server";

export async function saveAddressAction(
  address: Address,
  email: string,
  opts?: { skipValidation?: boolean }
) {
  const session = await getCheckoutSession();

  // Guard: Ensure basket exists
  if (!session.basket || session.basket.length === 0) {
    console.log("[SAVE ADDRESS] No basket in session, redirecting to basket");
    redirect("/basket");
  }

  if (!isEmail(email)) {
    return { status: "FIX" as const, errors: { message: "Please enter a valid email address." } };
  }

  // Get or create logger (use existing checkoutSessionId if present)
  const checkoutSessionId = session.checkoutSessionId || generateCheckoutSessionId();
  session.checkoutSessionId = checkoutSessionId;

  await logEvent({
    correlationId: checkoutSessionId,
    slice: 'address-submit',
    event: 'address_submit_start',
    data: { address: { city: address.city, postalCode: address.postalCode } },
    outcome: 'success',
  });

  // Check the address (TERYT registry; Google only when ADDRESS_VERIFY_MODE=google)
  const validationResult = await checkAddress(address, opts);
  console.log("[SAVE ADDRESS] validationResult.status:", validationResult.status);
  console.log("[SAVE ADDRESS] validationResult.address:", validationResult.address);

  await logEvent({
    correlationId: checkoutSessionId,
    slice: 'address-submit',
    event: 'address_validation_result',
    data: { status: validationResult.status },
    outcome: validationResult.status === 'ACCEPT' ? 'success' : 'error',
  });

  // Only proceed if validation succeeds
  if (validationResult.status !== "ACCEPT") {
    await logEvent({
      correlationId: checkoutSessionId,
      slice: 'address-submit',
      event: 'address_validation_failed',
      data: { errors: validationResult.errors },
      outcome: 'error',
    });
    return validationResult;
  }

  // Save validated address to session, preserving contact info from the original input
  session.address = {
    ...address,
    ...(validationResult.address || {}),
    geocode: validationResult.geocode,
    placeId: validationResult.placeId,
  };
  console.log("[SAVE ADDRESS] About to save session.address:", session.address);

  session.email = email;

  // Cascade invalidation: Delete downstream shipping data
  session.shippingCode = undefined;
  session.shippingCost = undefined;
  session.shippingMethodName = undefined;
  session.shippingCarrier = undefined;
  session.shippingEstimatedDays = undefined;
  session.shippingOffers = undefined;

  await session.save();
  console.log("[SAVE ADDRESS] Session saved. session.address after save:", session.address);

  await logEvent({
    correlationId: checkoutSessionId,
    slice: 'address-submit',
    event: 'address_saved',
    data: { hasAddress: !!session.address, basketItemCount: session.basket.length },
    outcome: 'success',
  });

  // Redirect to shipping page
  redirect("/checkout/shipping");
}
