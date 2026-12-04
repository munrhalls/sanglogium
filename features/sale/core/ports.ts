import type {
  Address,
  LedgerPosting,
  Offer,
  Parcel,
  Payment,
  PaymentStatus,
  PlaceResult,
  SaleOrder,
  ShippingOption,
} from "@/features/sale/core/types/saleTypes";
import type { ProviderRecord } from "@/features/sale/core/rules/machines";

export type IdempotencyRow = {
  key: string;
  hash: string;
  response: PlaceResult | null;
};

export type SaleTx = {
  findIdempotency(key: string): Promise<IdempotencyRow | null>;
  insertIdempotency(row: IdempotencyRow): Promise<boolean>;
  saveIdempotency(key: string, response: PlaceResult): Promise<void>;
  offersByIds(ids: readonly string[]): Promise<Offer[]>;
  decrementStock(productId: string, quantity: number): Promise<boolean>;
  restoreStock(productId: string, quantity: number): Promise<void>;
  insertOrder(order: SaleOrder): Promise<void>;
  insertPayment(payment: Payment): Promise<void>;
  getOrder(id: string): Promise<SaleOrder | null>;
  getPayment(id: string): Promise<Payment | null>;
  getPaymentForOrder(orderId: string): Promise<Payment | null>;
  setOrderStatus(id: string, status: SaleOrder["status"]): Promise<void>;
  setPayment(id: string, status: PaymentStatus, providerRef: string | null): Promise<void>;
  compareAndSetPayment(id: string, from: PaymentStatus, to: PaymentStatus, providerRef: string | null): Promise<boolean>;
  insertLedger(postings: readonly LedgerPosting[]): Promise<void>;
  ledgerForPayment(paymentId: string): Promise<LedgerPosting[]>;
  insertLedgerIfEmpty(paymentId: string, postings: readonly LedgerPosting[]): Promise<boolean>;
  listPayments(): Promise<Payment[]>;
  seenEvent(eventId: string): Promise<boolean>;
  markEvent(eventId: string): Promise<void>;
};

export type Finding = {
  paymentId: string;
  reason: "amount" | "ledger_unbalanced" | "captured_after_release" | "captured_before_ship" | "books_without_capture" | "provider_missing" | "capture_unknown" | "hold_left_open";
};

export type Store = {
  transaction<T>(fn: (tx: SaleTx) => Promise<T>): Promise<T>;
  readOffers(ids: readonly string[]): Promise<Offer[]>;
  readOrder(id: string): Promise<SaleOrder | null>;
  readLedger(paymentId: string): Promise<LedgerPosting[]>;
  listPayments(): Promise<Payment[]>;
  replaceFindings(findings: readonly Finding[]): Promise<void>;
  readFindings(): Promise<Finding[]>;
};

export type AuthorizeResult =
  | { status: "authorized"; providerRef: string }
  | { status: "declined" }
  | { status: "unknown" };

export type CaptureResult = { status: "captured"; providerRef: string } | { status: "unknown" };

export type SalePorts = {
  store: Store;
  matchAddress(input: unknown): Promise<Address | null>;
  quoteShipping(parcels: readonly Parcel[], address: Address): Promise<ShippingOption[]>;
  authorize(input: { paymentId: string; amountGrosz: number; idempotencyKey: string }): Promise<AuthorizeResult>;
  capture(input: { paymentId: string; amountGrosz: number; idempotencyKey: string }): Promise<CaptureResult>;
  voidHold(input: { paymentId: string; idempotencyKey: string }): Promise<"voided" | "unknown">;
  readProvider(input: { paymentId: string; providerRef: string | null }): Promise<ProviderRecord>;
  sendResult(input: { email: string; orderId: string; status: "confirmed" | "declined" | "confirming" }): Promise<void>;
  nextId(): string;
  webhookSecret: string;
};

export type ApplyInput = {
  payload: string;
  signature: string;
};
