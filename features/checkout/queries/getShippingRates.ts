import "server-only";
import type { CheckoutCatalog, ShippingRates } from "@/features/checkout/core/ports";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";
import type { ShippingOption } from "@/features/shipping";
import { calculatePackages } from "@/features/shipping";

export type ShippingRatesResult =
  | { kind: "ok"; shippingOptions: ShippingOption[] }
  | { kind: "error"; error: string };

// The carrier's rates for this basket going to this address.
export async function getShippingRates(
  ports: { catalogue: CheckoutCatalog; shipping: ShippingRates },
  input: { basket: CheckoutSession["basket"]; address: NonNullable<CheckoutSession["address"]> }
): Promise<ShippingRatesResult> {
  const products = await ports.catalogue.getProductsByIds(input.basket.map((item) => item.productId));

  let packages: { weight: number; width: number; height: number; length: number }[];
  try {
    packages = calculatePackages(input.basket, products);
  } catch (err) {
    const error = err instanceof Error ? err.message : "Failed to calculate shipping packages";
    console.error("[SHIPPING] Package calculation error:", error);
    return { kind: "error", error };
  }

  const shippingOptions = await ports.shipping.fetchShippingOptions({
    fromCountry: "PL",
    fromZip: process.env.SENDER_ADDRESS_DEFAULT_ZIP || "00-001",
    toCountry: input.address.regionCode,
    toZip: input.address.postalCode,
    packages,
  });
  return { kind: "ok", shippingOptions };
}
