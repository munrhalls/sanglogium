import { readAddress, type Address, type AddressReading } from "@/features/address";
import type { ShipTo } from "@/features/checkout/core/types/order";

// The ship-to travels as JSON in one payment metadata value, 500 characters at most.
const SHIP_TO_MAX = 450;

export function shipToOf({ regionCode, postalCode, street, streetNumber, city }: Address): ShipTo {
  return { regionCode, postalCode, street, streetNumber, city };
}

// The address a courier can use and the payment can carry, or the field at fault with a sentence for the buyer.
export function readCheckoutAddress(input: unknown): AddressReading {
  const reading = readAddress(input);
  if (reading.ok && JSON.stringify(shipToOf(reading.address)).length > SHIP_TO_MAX) {
    return { ok: false, field: "street", message: "The address is too long. Please shorten it." };
  }
  return reading;
}
