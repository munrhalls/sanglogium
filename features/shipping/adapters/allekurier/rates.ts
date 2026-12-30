import "server-only";
// AlleKurier courier quotes: POST https://allekurier.pl/api_v1/service_list, with the account's email and password as
// form fields. Quoting is read-only, it makes no shipment. Reference: https://github.com/AlleKurier/api_v1

import type { ShippingOption, ShippingRatesInput } from "@/features/shipping/core/types/shippingTypes";

interface AlleKurierService {
  Carrier?: { code?: string; name?: string };
  Service?: { code?: string; name?: string };
  Order?: { net?: number; gross?: number };
  Time?: { days?: string; description?: string };
}

const ENDPOINT = "https://allekurier.pl/api_v1/service_list";
const TIMEOUT_MS = 15000;

// The lightest parcel AlleKurier will quote, in kg. Goods weigh less than the parcel they ship in.
const MIN_PACKAGE_KG = 0.1;

// The services that bring the parcel to the typed address. The others (paczkomat, paczkawruchu,
// upsaccesspointtoaccesspoint) end at a locker or a shop, and an order has no field that names one.
// A code missing here is not offered, because an unknown service could end the same way.
const DOOR_SERVICES = new Set([
  "dpdclassic",
  "dhlstandard",
  "inpostcourier",
  "fedex",
  "kexstandard",
  "upsstandard",
  "upsexpress",
  "upsexpresssaver",
  "upsaccesspointtodoor",
]);

// "1-2" is 2, because the later day is the one to promise. No number is 1.
function parseDays(days: unknown): number {
  const numbers = String(days ?? "").split("-").map((part) => parseInt(part, 10)).filter(Number.isFinite);
  return numbers.length > 0 ? Math.max(...numbers) : 1;
}

async function fetchServices(input: ShippingRatesInput): Promise<AlleKurierService[]> {
  const email = process.env["ALLEKURIER_EMAIL"];
  const password = process.env["ALLEKURIER_PASSWORD"];
  if (!email || !password) throw new Error("ALLEKURIER_EMAIL or ALLEKURIER_PASSWORD is not set");

  const form = new URLSearchParams({
    "User[email]": email,
    "User[password]": password,
    "Order[package]": "parcel",
    "Order[cod]": "0",
    "Order[insurance]": "0",
    "Sender[country]": "PL",
    "Sender[postal_code]": process.env["SENDER_ADDRESS_DEFAULT_ZIP"] || "00-001",
    "Recipient[country]": input.toCountry,
    "Recipient[postal_code]": input.toZip,
  });
  input.packages.forEach((box, i) => {
    form.set(`Packages[${i}][weight]`, String(Math.max(box.weight, MIN_PACKAGE_KG)));
    form.set(`Packages[${i}][width]`, String(box.width));
    form.set(`Packages[${i}][height]`, String(box.height));
    form.set(`Packages[${i}][length]`, String(box.length));
    form.set(`Packages[${i}][custom]`, "0");
  });

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      "cache-control": "no-cache",
    },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS), // covers reading the answer too
  });
  if (!res.ok) throw new Error(`AlleKurier answered HTTP ${res.status}`);

  // `Error` is an empty list when all is well, else an object such as {"401": "..."}. The HTTP status is 200 both times.
  const answer = (await res.json()) as { Error?: object | null; Response?: AlleKurierService[] } | null;
  if (Object.keys(answer?.Error ?? {}).length > 0) {
    throw new Error(`AlleKurier refused: ${JSON.stringify(answer?.Error)}`);
  }
  if (!Array.isArray(answer?.Response)) throw new Error("AlleKurier answered without a list of services");
  return answer.Response;
}

// The services to the door for these boxes. An empty list means that no service takes them.
// Throws when the carrier does not answer or reports a fault.
export async function fetchShippingOptions(input: ShippingRatesInput): Promise<ShippingOption[]> {
  const services = await fetchServices(input);
  const offered = services.filter(
    ({ Service, Order }) => DOOR_SERVICES.has(Service?.code ?? "") && Number(Order?.gross) > 0
  );
  const leftOut = services.filter((service) => !offered.includes(service)).map(({ Service }) => Service?.code);
  console.log(`[ALLEKURIER] ${services.length} services, not offered: ${leftOut.join(", ") || "none"}`);

  return offered.map(({ Carrier, Service, Order, Time }) => ({
    provider: Carrier?.name || "Unknown",
    servicelevel: { name: Service?.name || "Unknown" },
    rateId: `${Carrier?.code ?? ""}_${Service?.code ?? ""}`,
    amount: Number(Order?.gross),
    currency: "PLN",
    estimatedDays: parseDays(Time?.days),
  }));
}
