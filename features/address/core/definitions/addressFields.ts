import type { Address } from "@/features/address/core/types/addressTypes";

// Where the shop delivers. One line more is one country more.
export const REGIONS = [{ code: "PL", label: "Poland" }] as const;

interface AddressField {
  label: string;
  maxLength: number;
  type?: "tel";
  autoComplete?: string;
  hint?: string;
}

// The address form, in the order a buyer fills it. A refusal names a field by its label.
// Street and house number have no autofill name: the standard has none for either alone, and "address-line1"
// makes a browser put both into Street.
export const ADDRESS_FIELDS: Record<keyof Address, AddressField> = {
  firstName: { label: "First name", maxLength: 100, autoComplete: "given-name" },
  lastName: { label: "Last name", maxLength: 100, autoComplete: "family-name" },
  phone: { label: "Phone number", maxLength: 30, type: "tel", autoComplete: "tel" },
  regionCode: { label: "Country", maxLength: 2, autoComplete: "country" },
  city: { label: "City", maxLength: 100, autoComplete: "address-level2" },
  street: {
    label: "Street",
    maxLength: 100,
    hint: "In a village without street names, enter the village name.",
  },
  streetNumber: { label: "House / flat number", maxLength: 100 },
  postalCode: { label: "Postal code", maxLength: 100, autoComplete: "postal-code" },
};
