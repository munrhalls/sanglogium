// start: how a stored shipping method, "<carrier>_<service>", begins. track: the parcel's page, completed by its number.
// InPost has three codes: "inpostk" in AlleKurier's live answers, "inpostcourier" in its list of codes, "inpost" for lockers.
const COURIERS = [
  { start: "dpd", name: "DPD", track: "https://tracktrace.dpd.com.pl/parcelDetails?p1=" },
  { start: "inpost", name: "InPost", track: "https://inpost.pl/sledzenie-przesylek?number=" },
  { start: "ups", name: "UPS", track: "https://www.ups.com/track?tracknum=" },
  { start: "dhl", name: "DHL", track: "https://www.dhl.com/pl-en/home/tracking.html?submit=1&tracking-id=" },
  { start: "fedex", name: "FedEx", track: "https://www.fedex.com/fedextrack/?trknbr=" },
];

const courierOf = (shipMethod: string) => COURIERS.find(({ start }) => shipMethod.startsWith(start));

// Null: a courier not listed above.
export const courierName = (shipMethod: string): string | null => courierOf(shipMethod)?.name ?? null;

export function trackingUrl(shipMethod: string, tracking: string): string | null {
  const courier = courierOf(shipMethod);
  return courier ? courier.track + encodeURIComponent(tracking) : null;
}
