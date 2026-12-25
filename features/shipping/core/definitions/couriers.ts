type Courier = { name: string; track: string };

// By the courier part of a stored shipping method, "<courier>_<service>". track: its parcel page, completed by the parcel's number.
const COURIERS = new Map<string, Courier>([
  ["dpd", { name: "DPD", track: "https://tracktrace.dpd.com.pl/parcelDetails?p1=" }],
  ["inpost", { name: "InPost", track: "https://inpost.pl/sledzenie-przesylek?number=" }],
  ["ups", { name: "UPS", track: "https://www.ups.com/track?tracknum=" }],
  ["dhl", { name: "DHL", track: "https://www.dhl.com/pl-en/home/tracking.html?submit=1&tracking-id=" }],
  ["gls", { name: "GLS", track: "https://gls-group.com/PL/en/parcel-tracking/?match=" }],
  ["fedex", { name: "FedEx", track: "https://www.fedex.com/fedextrack/?trknbr=" }],
]);

const courierOf = (shipMethod: string) => COURIERS.get(shipMethod.split("_")[0].toLowerCase());

// Null: a courier not listed above.
export const courierName = (shipMethod: string): string | null => courierOf(shipMethod)?.name ?? null;

export function trackingUrl(shipMethod: string, tracking: string): string | null {
  const courier = courierOf(shipMethod);
  return courier ? courier.track + encodeURIComponent(tracking) : null;
}
