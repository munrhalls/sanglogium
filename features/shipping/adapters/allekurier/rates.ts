import "server-only";
/**
 * AlleKurier Shipping Rates Fetcher
 *
 * Uses the AlleKurier API to fetch real calculated shipping rates.
 * Rate quoting is read-only and does not create actual shipments.
 *
 * API: POST https://allekurier.pl/api_v1/service_list
 * Auth: Username/password via form data (User[email], User[password])
 *
 * Reference: https://github.com/AlleKurier/api_v1
 */

import type { ShippingOption, ShippingRatesInput } from "@/features/shipping/core/types/shippingTypes";

interface AlleKurierService {
  Carrier: {
    code: string;
    name: string;
  };
  Service: {
    code: string;
    name: string;
  };
  Order: {
    net: number;
    gross: number;
  };
  Time: {
    days: string;
    description: string;
  };
}

// The lightest parcel AlleKurier will quote, in kg. Goods weigh less than the parcel they ship in.
const MIN_PACKAGE_KG = 0.1;

/**
 * Get AlleKurier credentials from environment variables
 */
function getCredentials(): { email: string | undefined; password: string | undefined } {
  return {
    email: process.env['ALLEKURIER_EMAIL'],
    password: process.env['ALLEKURIER_PASSWORD'],
  };
}

/**
 * Parse days string (e.g., "1-2") to number (use max value for conservative estimate)
 */
function parseDaysString(daysStr: string): number {
  if (!daysStr) return 1;

  const parts = daysStr.split('-').map(p => parseInt(p.trim()));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return Math.max(parts[0], parts[1]);
  }

  const single = parseInt(daysStr.trim());
  return !isNaN(single) ? single : 1;
}

/**
 * Fetch real shipping rates from AlleKurier API
 * Returns empty array if no credentials configured or API error
 */
async function fetchAlleKurierRates(
  input: ShippingRatesInput
): Promise<AlleKurierService[]> {
  const { email, password } = getCredentials();

  if (!email || !password) {
    console.log('[ALLEKURIER] No credentials configured');
    return [];
  }

  // Validate packages before calling external API
  if (!input.packages || input.packages.length === 0) {
    console.error('[ALLEKURIER] No packages provided — cannot fetch rates');
    return [];
  }

  const invalidPkg = input.packages.find(
    (p, i) =>
      !p ||
      typeof p.weight !== 'number' || p.weight <= 0 ||
      typeof p.width !== 'number' || p.width <= 0 ||
      typeof p.height !== 'number' || p.height <= 0 ||
      typeof p.length !== 'number' || p.length <= 0
  );

  if (invalidPkg) {
    console.error('[ALLEKURIER] Invalid package dimensions/weight detected');
    return [];
  }

  const ENDPOINT = 'https://allekurier.pl/api_v1/service_list';
  const TIMEOUT_MS = 15000;

  const params = new URLSearchParams();
  params.set('User[email]', email);
  params.set('User[password]', password);
  params.set('Order[package]', 'parcel');
  params.set('Order[cod]', '0');
  params.set('Order[insurance]', '0');
  params.set('Sender[country]', input.fromCountry);
  params.set('Sender[postal_code]', input.fromZip);
  params.set('Recipient[country]', input.toCountry);
  params.set('Recipient[postal_code]', input.toZip);

  input.packages.forEach((pkg, i) => {
    params.set(`Packages[${i}][weight]`, String(Math.max(pkg.weight, MIN_PACKAGE_KG)));
    params.set(`Packages[${i}][width]`, String(pkg.width));
    params.set(`Packages[${i}][height]`, String(pkg.height));
    params.set(`Packages[${i}][length]`, String(pkg.length));
    params.set(`Packages[${i}][custom]`, '0');
  });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
        'cache-control': 'no-cache',
      },
      body: params,
      signal: controller.signal,
    });

    clearTimeout(timer);

    const rawBody = await res.text();
    let data;

    try {
      data = JSON.parse(rawBody);
    } catch {
      console.error('[ALLEKURIER] Response is not valid JSON:', rawBody.substring(0, 200));
      return [];
    }

    if (!res.ok) {
      console.error(`[ALLEKURIER] HTTP ${res.status} - API rejected the request`);
      return [];
    }

    if (data.Error && Array.isArray(data.Error) && data.Error.length > 0) {
      console.error('[ALLEKURIER] API returned errors:', data.Error);
      return [];
    }

    if (!data.Response || !Array.isArray(data.Response)) {
      console.error('[ALLEKURIER] Unexpected response structure');
      return [];
    }

    const services = data.Response;

    console.log(`[ALLEKURIER] ${input.fromCountry}->${input.toCountry}: ${services.length} services`);
    return services;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      console.error(`[ALLEKURIER] Request timed out after ${TIMEOUT_MS / 1000}s`);
    } else {
      console.error('[ALLEKURIER] Fetch failed:', err);
    }
    return [];
  }
}

/**
 * Transform AlleKurier service to ShippingOption interface
 * Mapping:
 * - provider ← Carrier.name
 * - servicelevel.name ← Service.name
 * - rateId ← Carrier.code + Service.code
 * - amount ← Order.gross (B2C gross price)
 * - currency ← "PLN"
 * - estimatedDays ← parse Time.days
 */
function transformAlleKurierToShippingOption(
  service: AlleKurierService
): ShippingOption {
  const carrier = service.Carrier || {};
  const svc = service.Service || {};
  const order = service.Order || {};
  const time = service.Time || {};

  return {
    provider: carrier.name || 'Unknown',
    servicelevel: { name: svc.name || 'Unknown' },
    rateId: `${carrier.code || ''}_${svc.code || ''}`,
    amount: order.gross || 0,
    currency: 'PLN',
    estimatedDays: parseDaysString(time.days),
  };
}

/**
 * Fetch courier services and return them mapped to shipping options.
 */
export async function fetchShippingOptions(
  input: ShippingRatesInput
): Promise<ShippingOption[]> {
  const services = await fetchAlleKurierRates(input);
  return services.map(transformAlleKurierToShippingOption);
}
