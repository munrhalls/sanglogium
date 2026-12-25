// Bounds of a real basket. The numbers come from the browser, and the parcel split in
// getCheapestShippingRate loops once per courier limit of the weight it is given, so an
// unchecked number can stall the Worker.
const MAX_PARCEL_LINES = 50;
const MAX_SIDE_CM = 300;
const MAX_ITEM_WEIGHT_G = 200000;

function inRange(n: unknown, max: number): boolean {
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max;
}

// True when parcelData is a list of 1 to 50 parcels whose sides are above 0 and at most 300 cm
// and whose weights are above 0 and at most 200000 g.
export function isParcelListInBounds(parcelData: unknown): boolean {
  if (!Array.isArray(parcelData) || parcelData.length < 1 || parcelData.length > MAX_PARCEL_LINES) return false;
  return parcelData.every(
    (p: Record<string, unknown> | null) =>
      p !== null &&
      typeof p === "object" &&
      inRange(p.length, MAX_SIDE_CM) &&
      inRange(p.width, MAX_SIDE_CM) &&
      inRange(p.height, MAX_SIDE_CM) &&
      inRange(p.weight, MAX_ITEM_WEIGHT_G)
  );
}
