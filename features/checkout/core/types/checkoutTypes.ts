
import type { PaymentMethodDetails } from '@/features/order';
import type { Line, PayResult, ShipTo } from '@/features/checkout/core/types/order';

export type OwnerNotice = { key: string; subject: string; text: string };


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
  shippingOffers?: Array<{ rateId: string; priceInCents: number }>;
  paymentIntentId?: string;
  completedPaymentIntentId?: string;
  lastPaymentIntentId?: string; // Set for any PI processed by return handler (not just succeeded)
  checkoutSessionId?: string; // Unified Trace ID for checkout flow logging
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
  set: (counts: { id: string; stock: number }[]) => Promise<void>;
  read: () => Promise<{ id: string; stock: number | null; reservedStock: number | null }[]>;
};

export interface OrderForSuccessPage {
  _id: string;
  orderNumber: string;
  customerEmail: string;
  isGuest: boolean;
  items: Array<{
    productId: string;
    name: string;
    quantity: number;
    fulfilled?: number;
    price: number;
    subtotal: number;
  }>;
  pricing: {
    subtotal: number;
    shipping: number;
    tax: number;
    discount: number;
    total: number;
    currency: string;
  };
  shippingAddress: {
    name: string;
    line1: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
    phone?: string;
  };
  shippingMethod?: {
    name: string;
    carrier: string;
    price: number;
    estimatedDays?: number;
  };
  status: string;
  dates: {
    orderedAt: string;
  };
}

export interface PaymentProduct {
  _id: string;
  name: string | null;
  price_data: { unit_amount: number } | null;
  stock: number | null;
  imageUrl: string | null;
}


export type PaymentSnapshot = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  receiptEmail: string | null;
  metadata: Record<string, string>;
  paymentMethod: PaymentMethodDetails | null;
  failureMessage: string | null;
};

export type PaymentHandle = {
  id: string;
  clientSecret: string | null;
};

export type PaymentEvent = {
  id: string;
  rawType: string;
  kind: "succeeded" | "failed" | "canceled" | "other";
  payment: PaymentSnapshot | null;
};
