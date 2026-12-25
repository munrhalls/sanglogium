// Client door: parcel rules, shipping labels, couriers' names and tracking pages, and the browser's country detection.

export { calculatePackages, DEFAULT_PARCEL } from './core/rules/parcelCalculator';
export { dedupeShippingLabel } from './core/rules/shippingLabel';
export { courierName, trackingUrl } from './core/definitions/couriers';
export { detectCountry } from './state/detectCountry';
export type { ShippingOption, ShippingRatesInput } from './core/types/shippingTypes';
