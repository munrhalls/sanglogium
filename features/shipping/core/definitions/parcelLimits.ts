import type { Parcel } from "@/features/shipping/core/types/shippingTypes";

// The most units one order can ship. Packing goes through every unit, so their number needs a bound.
export const MAX_UNITS = 50;

// One box at the carriers' normal price. AlleKurier's quotes on 2026-12-25: a side of 121 cm costs 66.81 instead of
// 27.64 at one carrier and is refused by another, and a second box doubles the price.
export const MAX_BOX_WEIGHT_G = 25000;
export const MAX_BOX_VOLUME_CM3 = 99000;
export const MAX_BOX_SIDE_CM = 120;

// Stands in for a product without parcel data: a typical headphone box.
export const DEFAULT_PARCEL: Parcel = { length: 25, width: 20, height: 15, weight: 500 };
