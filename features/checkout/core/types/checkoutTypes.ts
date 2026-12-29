import type { Line, PayResult, ShipTo } from '@/features/checkout/core/types/order';

// Checkout-owned product shape (cycle guard): only the fields checkout reads.
export type CheckoutProduct = {
  _id: string;
  name?: string | null;
  parcel?: {
    length: number;
    width: number;
    height: number;
    weight: number;
  };
};

export interface CheckoutSession {
  basket: Array<{ productId: string; quantity: number }>;
  address?: {
    firstName: string;
    lastName: string;
    phone: string;
    regionCode: string;
    postalCode: string;
    street: string;
    streetNumber: string;
    city: string;
    geocode?: {
      location: {
        latitude: number;
        longitude: number;
      };
    };
    placeId?: string;
  };
  email?: string;
  shippingCode?: string;
  shippingCost?: number;
  shippingMethodName?: string;
  shippingCarrier?: string;
  shippingEstimatedDays?: number;
  shippingFor?: string; // the goods the chosen rate was quoted for (core/rules/goods.ts)
  orderId?: string; // the order the last Pay made or found
  completedOrderId?: string; // the last order whose payment succeeded
}

// What POST /api/checkout/orders answers. holdUntil and heldUntil: epoch ms.
export type PayResponse =
  | { ok: true; total: number; clientSecret: string; holdUntil: number }
  | {
      ok: false;
      reason: Extract<PayResult, { ok: false }>["reason"] | "bad_request" | "error";
      total?: number;
      heldUntil?: number;
      paymentId?: string; // with paid_already, the paid payment
    };

// The paid order as the success page shows it. Money in grosz.
export type Receipt = {
  orderId: string;
  lines: Line[];
  shipMethod: string;
  shipGrosz: number;
  totalGrosz: number;
  name: string;
  phone: string;
  email: string;
  shipTo: ShipTo;
};

export type ReceiptResult =
  | { kind: "succeeded"; receipt: Receipt }
  | { kind: "verificationFailed" | "processing" | "declined" | "canceled" | "unexpected" };

// The products slice's stock count writes, as the checkout needs them.
export type StockCounts = {
  revisions?: (ids: string[]) => Promise<Map<string, string>>;
  set: (counts: { id: string; stock: number }[], revisions?: Map<string, string>) => Promise<void>;
  read: () => Promise<{ id: string; stock: number | null; reservedStock: number | null }[]>;
};

export interface PaymentProduct {
  _id: string;
  name: string | null;
  stock: number | null;
  imageUrl: string | null;
}
