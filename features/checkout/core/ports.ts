import type { ShippingOption, ShippingRatesInput } from "@/features/shipping";
import type {
  CheckoutSession,
  PaymentProduct,
  CheckoutProduct,
} from "./types/checkoutTypes";
import type {
  MoneyMove,
  OrderView,
  BuyerOrder,
  PaidOrder,
  Payment,
  RebuildInput,
  ReserveInput,
  ReserveResult,
  ShipTo,
} from "@/features/checkout/core/types/order";

export type CheckoutCatalog = {
  getPaymentProducts: (ids: string[]) => Promise<PaymentProduct[]>;
  getProductsByIds: (ids: string[]) => Promise<CheckoutProduct[]>;
};

export type ShippingRates = { fetchShippingOptions: (input: ShippingRatesInput) => Promise<ShippingOption[]> };

type CheckoutSessionHandle = CheckoutSession & {
  save: () => Promise<void>;
  destroy: () => void;
};

export type CheckoutSessions = {
  getCheckoutSession: () => Promise<CheckoutSessionHandle>;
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
  orderSummariesByPi(ids: string[]): Promise<Map<string, Pick<OrderView, "state" | "totalGrosz">>>
  endedHolds(now: number): Promise<string[]>
  paidOrders(since: number): Promise<PaidOrder[]>                             // paid or sent since then, still to send, or unsent with money moved since then; newest first
  ordersById(ids: string[]): Promise<PaidOrder[]>                             // the paid ones among them, newest first
  buyers(): Promise<{ orderId: string; name: string; email: string }[]>       // of every paid order, newest first
  markSent(orderId: string, tracking: string, at: number): Promise<boolean>   // false: not to send (sent already, or its money went back)
  markEmailed(orderId: string, tracking: string): Promise<void>               // the email service took the buyer's email with this number
  undoSent(orderId: string): Promise<boolean>                                 // false: it was not sent
  shelf(): Promise<{ offerId: string; free: number; reserved: number }[]>     // units on the shelf = free + reserved
  setShelf(offerId: string, seen: number, count: number): Promise<"set" | "changed" | "reserved">   // changed: the shelf no longer holds `seen`; reserved: `count` is below the reserved units
  ordersOf(email: string): Promise<BuyerOrder[]>         // every order paid with this email, newest first
  hasUnsent(email: string): Promise<boolean>             // a paid order with this email waits for its parcel, and its money did not all go back
  moveOrders(from: string, to: string): Promise<void>   // a customer's confirmed email changed
  checks(expectedCharges?: ReadonlyMap<string, string>): Promise<string[]>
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
