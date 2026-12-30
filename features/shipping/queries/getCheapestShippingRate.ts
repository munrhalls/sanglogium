import "server-only";
import type { ShippingRates } from "@/features/shipping/core/ports";
import { isParcelListInBounds } from "@/features/shipping/core/rules/parcelBounds";
import { packParcels } from "@/features/shipping/core/rules/parcelCalculator";
import type { ShippingOption } from "@/features/shipping/core/types/shippingTypes";

// The basket's estimate: the cheapest service for these units, one parcel per unit.
// Null when the list is not a real basket's or the carrier does not answer.
export async function getCheapestShippingRate(
  ports: { shipping: ShippingRates },
  input: { parcelData: unknown }
): Promise<ShippingOption | null> {
  if (!isParcelListInBounds(input.parcelData)) return null;

  try {
    const options = await ports.shipping.fetchShippingOptions({
      toCountry: "PL",
      toZip: "02-001", // the carriers' prices are the same for every Polish postal code
      packages: packParcels(input.parcelData),
    });
    return options.reduce<ShippingOption | null>(
      (cheapest, option) => (cheapest && cheapest.amount <= option.amount ? cheapest : option),
      null
    );
  } catch (error) {
    console.error("[SHIPPING] No estimate:", error);
    return null;
  }
}
