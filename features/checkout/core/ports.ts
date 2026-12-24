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
import type {
  MoneyMove,
  OrderView,
  Payment,
  RebuildInput,
  ReserveInput,
  ReserveResult,
  ShipTo,
} from "@/features/checkout/core/types/order";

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

// New checkout (docs/features/checkout/design.md §13).
export type Statement = { sql: string; args: (string | number | null)[] }
export type Db = {   // the part of @libsql/client the store uses; rows are read by column name
  execute(s: Statement): Promise<{ rows: Record<string, unknown>[]; rowsAffected: number }>
  batch(s: Statement[], mode: "write"): Promise<{ rows: Record<string, unknown>[]; rowsAffected: number }[]>
}
export type Store = {
  reserve(r: ReserveInput): Promise<ReserveResult>
  attachPi(orderId: string, pi: string): Promise<boolean>
  markPaid(orderId: string, chargeId: string, amount: number, at: number): Promise<"paid" | "already">
  markExpired(orderId: string, at: number, pi: string | null): Promise<boolean>
  recordMoney(orderId: string, kind: MoneyMove["kind"], amount: number, stripeId: string, at: number): Promise<boolean>
  rebuildPaid(r: RebuildInput): Promise<{ short: { offerId: string; units: number }[] }>
  addUnits(offerId: string, n: number): Promise<number>
  stock(): Promise<{ offerId: string; unsold: number }[]>
  orderView(orderId: string): Promise<OrderView | null>
  orderByPi(pi: string): Promise<OrderView | null>
  endedHolds(now: number): Promise<string[]>
  checks(): Promise<string[]>
}
export type Bank = {
  createPayment(p: { amount: number; metadata: Record<string, string>; shipping: { name: string; phone: string; address: ShipTo }; receiptEmail: string; idempotencyKey: string }): Promise<Payment>
  readPayment(id: string): Promise<Payment>
  cancelPayment(id: string, idempotencyKey: string): Promise<Payment>
  moneyMoves(paymentId: string): Promise<MoneyMove[]>
  succeededSince(epochSeconds: number): Promise<Payment[]>
  moneyMovesSince(epochSeconds: number): Promise<MoneyMove[]>
  readEvent(rawBody: string, signature: string): Promise<{ type: string; paymentId: string }>
}
// Bank methods throw an error whose kind is "unavailable" (no answer, outcome unknown) or "refused" (Stripe said no); readEvent checks the signature locally, so it is never "unavailable".
// Commands read kind, never instanceof, so the proofs' stand-in bank needs no runtime import.
export type BotCheck = { verify(token: string): Promise<boolean> }
export type Catalog = { prices(ids: string[]): Promise<{ id: string; title: string; unitGrosz: number | null }[]> }
export type Clock = { now(): number }               // epoch ms
export type Ports = { store: Store; bank: Bank; catalog: Catalog; clock: Clock }
