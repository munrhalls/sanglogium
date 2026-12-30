import { ADDRESS_FIELDS, REGIONS } from "@/features/address/core/definitions/addressFields";
import type { Address, AddressReading } from "@/features/address/core/types/addressTypes";

const refuse = (field: keyof Address, message: string): AddressReading => ({ ok: false, field, message });

// The address a courier can use, cleaned, or the first field that is surely wrong.
// No street register is asked: the public one refused 24 of 28 real addresses.
export function readAddress(input: unknown): AddressReading {
  const given = (input ?? {}) as Record<string, unknown>;
  const address = {} as Address;
  for (const field of Object.keys(ADDRESS_FIELDS) as (keyof Address)[]) {
    const { label, maxLength } = ADDRESS_FIELDS[field];
    const raw = given[field];
    const value = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
    if (!value) return refuse(field, `${label} is required.`);
    if (value.length > maxLength) return refuse(field, `${label} must be at most ${maxLength} characters.`);
    address[field] = value;
  }

  const digits = address.phone.replace(/[\s().+/-]/g, "");
  if (!/^\d{9,15}$/.test(digits)) return refuse("phone", "Phone number must have 9 to 15 digits.");

  if (!REGIONS.some((region) => region.code === address.regionCode)) {
    return refuse("regionCode", "We deliver within Poland only.");
  }

  const postalCode = /^(\d{2})[\s-]?(\d{3})$/.exec(address.postalCode);
  if (!postalCode) return refuse("postalCode", "Postal code must look like 00-001.");

  return { ok: true, address: { ...address, postalCode: `${postalCode[1]}-${postalCode[2]}` } };
}
