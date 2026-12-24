import "server-only";
import { redirect } from "next/navigation";
import type {
  CheckoutSessions,
  CheckoutCatalog,
  ShippingRates,
} from "@/features/checkout/core/ports";
import { isOffered } from "@/features/checkout/core/rules/shippingRate";
import { getShippingRates } from "@/features/checkout/queries/getShippingRates";
import type { ShippingOption } from "@/features/shipping";

type ShippingPageData =
  | { kind: "ok"; shippingOptions: ShippingOption[]; savedRateId?: string }
  | { kind: "error"; error: string };

// Reads only: a page may not write the session while rendering.
export async function getShippingPageData(ports: {
  sessions: CheckoutSessions;
  catalogue: CheckoutCatalog;
  shipping: ShippingRates;
}): Promise<ShippingPageData> {
  const session = await ports.sessions.getCheckoutSession();

  // Guard: Redirect to address if session.address missing
  if (!session.address) {
    console.log("[SHIPPING PAGE] No address in session, redirecting to address");
    redirect("/checkout/address");
  }

  // Guard: Redirect to basket if session.basket missing or empty
  if (!session.basket || session.basket.length === 0) {
    console.log("[SHIPPING PAGE] No basket in session, redirecting to basket");
    redirect("/basket");
  }

  const rates = await getShippingRates(ports, { basket: session.basket, address: session.address });
  if (rates.kind === "error") return rates;

  const stillOffered = isOffered(rates.shippingOptions, session.shippingCode, session.shippingCost);
  return { ...rates, savedRateId: stillOffered ? session.shippingCode : undefined };
}
