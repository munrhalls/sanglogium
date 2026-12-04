export type Offer = {
  productId: string;
  title: string;
  priceGrosz: number;
  vatBps: number;
  stock: number;
  weightGrams: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
};

export type LineRequest = {
  productId: string;
  quantity: number;
};

export type Parcel = {
  weightGrams: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
};

export type QuotedLine = {
  productId: string;
  title: string;
  quantity: number;
  unitPriceGrosz: number;
  vatBps: number;
  lineGrossGrosz: number;
  lineVatGrosz: number;
};

export type Quote = {
  lines: QuotedLine[];
  goodsGrossGrosz: number;
  goodsVatGrosz: number;
  parcels: Parcel[];
};

export type Address = {
  name: string;
  email: string;
  line1: string;
  postalCode: string;
  city: string;
};

export type ShippingOption = {
  serviceId: string;
  label: string;
  priceGrosz: number;
};

export type OrderStatus = "confirming" | "confirmed" | "declined" | "cancelled" | "shipped";

export type PaymentStatus =
  | "pending"
  | "unknown"
  | "authorized"
  | "declined"
  | "voided"
  | "capturing"
  | "captured";

export type SaleOrder = {
  id: string;
  status: OrderStatus;
  email: string;
  address: Address;
  lines: QuotedLine[];
  parcels: Parcel[];
  serviceId: string;
  goodsGrossGrosz: number;
  goodsVatGrosz: number;
  shippingGrosz: number;
  totalGrosz: number;
  paymentId: string;
};

export type Payment = {
  id: string;
  orderId: string;
  attemptKey: string;
  status: PaymentStatus;
  amountGrosz: number;
  providerRef: string | null;
};

export type LedgerPosting = {
  id: string;
  paymentId: string;
  account: "provider_receivable" | "sales";
  side: "debit" | "credit";
  amountGrosz: number;
};

export type PlaceResult =
  | {
      ok: true;
      orderId: string;
      status: "confirmed" | "declined" | "confirming";
      totalGrosz: number;
    }
  | { ok: false; error: "in_progress" }
  | { ok: false; error: "idempotency_key_reused" }
  | { ok: false; error: "price_changed"; totalGrosz: number }
  | {
      ok: false;
      error:
        | "address"
        | "stock"
        | "vat"
        | "lines"
        | "shipping"
        | "unknown_product"
        | "quantity"
        | "empty"
        | "price";
    };

export type ProviderEventName = "authorized" | "declined" | "captured" | "voided";

export type ProviderEvent = {
  eventId: string;
  paymentId: string;
  name: ProviderEventName;
  providerRef: string | null;
  amountGrosz: number | null;
};
