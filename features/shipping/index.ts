// Client door: parcel rules and shipping labels.

export { DEFAULT_PARCEL } from './core/definitions/parcelLimits';
export { calculatePackages } from './core/rules/parcelCalculator';
export { dedupeShippingLabel } from './core/rules/shippingLabel';
export type { ShippingOption, ShippingRatesInput } from './core/types/shippingTypes';
