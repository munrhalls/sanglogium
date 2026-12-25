import { MAX_UNITS } from "@/features/shipping/core/definitions/parcelLimits";
import type { Parcel } from "@/features/shipping/core/types/shippingTypes";

// Bounds of a real unit. The numbers come from the browser or the CMS, so each is checked before it is used.
const MAX_SIDE_CM = 300;
const MAX_ITEM_WEIGHT_G = 200000;

function inRange(n: unknown, max: number): boolean {
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max;
}

// True when every side is above 0 and at most 300 cm and the weight is above 0 and at most 200000 g.
export function isParcel(value: unknown): value is Parcel {
  if (typeof value !== "object" || value === null) return false;
  const { length, width, height, weight } = value as Record<string, unknown>;
  return (
    inRange(length, MAX_SIDE_CM) &&
    inRange(width, MAX_SIDE_CM) &&
    inRange(height, MAX_SIDE_CM) &&
    inRange(weight, MAX_ITEM_WEIGHT_G)
  );
}

// True for a list of 1 to 50 such parcels.
export function isParcelListInBounds(value: unknown): value is Parcel[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= MAX_UNITS && value.every(isParcel);
}
