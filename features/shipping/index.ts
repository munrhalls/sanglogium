// Client door: parcel rules, shipping labels, and couriers' names and tracking pages.

export { DEFAULT_PARCEL } from './core/definitions/parcelLimits';
export { calculatePackages } from './core/rules/parcelCalculator';
export { dedupeShippingLabel } from './core/rules/shippingLabel';
export { courierName, trackingUrl } from './core/definitions/couriers';
export type { ShippingOption, ShippingRatesInput } from './core/types/shippingTypes';
