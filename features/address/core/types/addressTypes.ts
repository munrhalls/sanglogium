export type Address = {
  firstName: string;
  lastName: string;
  phone: string;
  regionCode: string;
  postalCode: string;
  street: string;
  streetNumber: string;
  city: string;
};

// What reading an address gives: the cleaned address, or the field at fault and a sentence for the buyer.
export type AddressReading =
  | { ok: true; address: Address }
  | { ok: false; field: keyof Address; message: string };
