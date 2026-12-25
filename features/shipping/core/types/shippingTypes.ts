// One unit as the shop stores it: sides in cm, weight in grams.
export type Parcel = { length: number; width: number; height: number; weight: number };

// One box as the carrier quotes it: sides in cm, weight in kg.
export type ShippingBox = { length: number; width: number; height: number; weight: number };

export type ShippingRatesInput = {
  toCountry: string;
  toZip: string;
  packages: ShippingBox[];
};

export type ShippingOption = {
  provider: string;
  servicelevel: { name: string };
  rateId: string;
  amount: number;
  currency: string;
  estimatedDays: number;
};
