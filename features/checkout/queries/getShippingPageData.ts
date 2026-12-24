import "server-only";
import { redirect } from "next/navigation";
import type {
  CheckoutSessions,
  CheckoutCatalog,
  ShippingRates,
} from "@/features/checkout/core/ports";
import type { ShippingOption } from "@/features/shipping";
import { calculatePackages } from "@/features/shipping";

type ShippingPageData =
  | { kind: "ok"; shippingOptions: ShippingOption[] }
  | { kind: "error"; error: string };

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

  // Fetch parcel data from Sanity
  const basketIds = session.basket.map((item) => item.productId);
  console.log("[SHIPPING PAGE] Fetching products for basket IDs:", basketIds);

  const products = await ports.catalogue.getProductsByIds(basketIds);
  console.log("[SHIPPING PAGE] Fetched products:", products.length);

  // Calculate packages using shared utility (handles quantity aggregation)
  let packages: { weight: number; width: number; height: number; length: number }[] = [];
  let packageError: string | null = null;
  try {
    packages = calculatePackages(session.basket, products);
  } catch (err) {
    packageError = err instanceof Error ? err.message : "Failed to calculate shipping packages";
    console.error("[SHIPPING PAGE] Package calculation error:", packageError);
  }

  if (packageError) {
    return { kind: "error", error: packageError };
  }

  console.log("[SHIPPING PAGE] Calculated packages:", packages.length);
  console.log("[SHIPPING PAGE] Parcel dimensions:", JSON.stringify(packages, null, 2));

  // Call AlleKurier API
  const senderZip = process.env.SENDER_ADDRESS_DEFAULT_ZIP || "00-001";
  const ratesInput = {
    fromCountry: "PL",
    fromZip: senderZip,
    toCountry: session.address.regionCode,
    toZip: session.address.postalCode,
    packages,
  };

  const shippingOptions = await ports.shipping.fetchShippingOptions(ratesInput);

  console.log("[SHIPPING PAGE] AlleKurier rates:", shippingOptions.length);

  const shippingOffers = [];
  for (const option of shippingOptions) {
    const priceInCents = Math.round(option.amount * 100);
    if (typeof option.rateId === "string" && option.rateId !== "" && Number.isSafeInteger(priceInCents) && priceInCents >= 1) {
      shippingOffers.push({ rateId: option.rateId, priceInCents });
    }
  }
  session.shippingOffers = shippingOffers;
  const stillOffered = shippingOffers.some((offer) => offer.rateId === session.shippingCode && offer.priceInCents === session.shippingCost);
  if (!stillOffered) {
    session.shippingCode = undefined;
    session.shippingCost = undefined;
    session.shippingMethodName = undefined;
    session.shippingCarrier = undefined;
    session.shippingEstimatedDays = undefined;
  }
  await session.save();

  return { kind: "ok", shippingOptions };
}
