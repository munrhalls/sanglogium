import "server-only";
import type { CheckoutCatalog, ShippingRates } from "@/features/checkout/core/ports";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";
import type { ShippingOption, ShippingRatesInput } from "@/features/shipping";
import { calculatePackages } from "@/features/shipping";

export type ShippingRatesResult =
  | { kind: "ok"; shippingOptions: ShippingOption[] }
  | { kind: "error"; error: string };

// The carrier's rates for this basket going to this address. An error is a sentence for the buyer.
export async function getShippingRates(
  ports: { catalogue: CheckoutCatalog; shipping: ShippingRates },
  input: { basket: CheckoutSession["basket"]; address: NonNullable<CheckoutSession["address"]> }
): Promise<ShippingRatesResult> {
  const products = await ports.catalogue.getProductsByIds(input.basket.map((item) => item.productId));

  let packages: ShippingRatesInput["packages"];
  try {
    packages = calculatePackages(input.basket, products);
  } catch (err) {
    const error = err instanceof Error ? err.message : "Failed to calculate shipping packages";
    console.error("[SHIPPING] Package calculation error:", error);
    return { kind: "error", error };
  }

  try {
    const shippingOptions = await ports.shipping.fetchShippingOptions({
      toCountry: input.address.regionCode,
      toZip: input.address.postalCode,
      packages,
    });
    return { kind: "ok", shippingOptions };
  } catch (err) {
    console.error("[SHIPPING] The carrier did not answer:", err);
    return { kind: "error", error: "We could not reach the carrier. Please try again." };
  }
}
