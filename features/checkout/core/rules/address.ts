import { FIELD_MAX, PHONE_MAX, SHIP_TO_MAX } from "@/features/checkout/core/definitions/addressCaps";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";
import type { ShipTo } from "@/features/checkout/core/types/order";

type Address = NonNullable<CheckoutSession["address"]>;

const FIELDS = [
  ["firstName", "First name", FIELD_MAX],
  ["lastName", "Last name", FIELD_MAX],
  ["phone", "Phone number", PHONE_MAX],
  ["regionCode", "Country", FIELD_MAX],
  ["postalCode", "Postal code", FIELD_MAX],
  ["street", "Street", FIELD_MAX],
  ["streetNumber", "Number", FIELD_MAX],
  ["city", "City", FIELD_MAX],
] as const;

export function shipToOf({ regionCode, postalCode, street, streetNumber, city }: Address): ShipTo {
  return { regionCode, postalCode, street, streetNumber, city };
}

// Null when every field is filled and within its cap; else a sentence naming the fault.
export function addressFault(address: Address): string | null {
  for (const [key, label, max] of FIELDS) {
    const value: unknown = address[key];
    if (typeof value !== "string" || !value.trim()) return `${label} is required.`;
    if (value.length > max) return `${label} must be at most ${max} characters.`;
  }
  if (JSON.stringify(shipToOf(address)).length > SHIP_TO_MAX) return "The address is too long. Please shorten it.";
  return null;
}
