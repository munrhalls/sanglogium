import type { ShippingOption, ShippingRatesInput } from "@/features/shipping";
import type {
  CreateOrderResult,
  OrderConfirmationEmailData,
  PaidPayment,
} from "@/features/order";
import type {
  CheckoutSession,
  OrderForSuccessPage,
  OwnerNotice,
  PaymentProduct,
  CheckoutProduct,
  PaymentSnapshot,
  PaymentHandle,
  PaymentEvent,
} from "./types/checkoutTypes";

export type Orders = {
  createOrderFromPayment: (
    payment: PaidPayment
  ) => Promise<CreateOrderResult>;
  getOrderByPaymentIntentId: (
    paymentIntentId: string
  ) => Promise<OrderForSuccessPage | null>;
};

export type CheckoutCatalog = {
  getPaymentProducts: (ids: string[]) => Promise<PaymentProduct[]>;
  getProductsByIds: (ids: string[]) => Promise<CheckoutProduct[]>;
  getProductUnitAmountsByIds: (
    ids: string[]
  ) => Promise<{ _id: string; price_data: { unit_amount: number } | null; stock: number | null }[]>;
};

export type ShippingRates = { fetchShippingOptions: (input: ShippingRatesInput, traceId?: string) => Promise<ShippingOption[]> };


type CheckoutSessionHandle = CheckoutSession & {
  save: () => Promise<void>;
  destroy: () => void;
};

export type CheckoutSessions = {
  getCheckoutSession: () => Promise<CheckoutSessionHandle>;
};

export type Payments = {
  retrievePayment: (paymentId: string) => Promise<PaymentSnapshot>;
  parseWebhookEvent: (
    rawBody: string,
    signature: string,
    secret: string
  ) => Promise<PaymentEvent>;
  updatePaymentAmount: (
    paymentId: string,
    amount: number,
    metadata: Record<string, string>,
    idempotencyKey: string
  ) => Promise<PaymentHandle>;
  createPayment: (
    amount: number,
    metadata: Record<string, string>,
    idempotencyKey: string
  ) => Promise<PaymentHandle>;
  listPayments: (createdSince: number) => Promise<PaymentSnapshot[]>;
};

export type OrderEmails = {
  sendOrderConfirmationEmail: (data: OrderConfirmationEmailData) => Promise<void>;
  sendOwnerNotice: (notice: OwnerNotice) => Promise<void>;
};
