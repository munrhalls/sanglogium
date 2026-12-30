import type { ShippingOption, ShippingRatesInput } from "./types/shippingTypes";

export type ShippingRates = {
  fetchShippingOptions: (input: ShippingRatesInput) => Promise<ShippingOption[]>;
};
