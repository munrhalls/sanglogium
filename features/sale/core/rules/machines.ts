import type { LedgerPosting, Payment, PaymentStatus, SaleOrder } from "@/features/sale/core/types/saleTypes";

export type OrderStatus = SaleOrder["status"];

const paymentMoves: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: ["authorized", "declined", "unknown", "voided"],
  unknown: ["authorized", "declined", "voided"],
  authorized: ["capturing", "voided", "declined"],
  capturing: ["captured", "declined", "voided"],
  declined: [],
  voided: [],
  captured: [],
};

const repairCaptureFrom: readonly PaymentStatus[] = ["pending", "unknown", "authorized", "capturing"];

const orderMoves: Record<OrderStatus, readonly OrderStatus[]> = {
  confirming: ["confirmed", "declined", "cancelled"],
  confirmed: ["shipped", "cancelled", "declined"],
  declined: [],
  cancelled: [],
  shipped: [],
};

export function canPay(from: PaymentStatus, to: PaymentStatus): boolean {
  return paymentMoves[from].includes(to);
}

export function canRepairCapture(from: PaymentStatus): boolean {
  return repairCaptureFrom.includes(from);
}

export function canOrder(from: OrderStatus, to: OrderStatus): boolean {
  return orderMoves[from].includes(to);
}

export type ProviderRecord =
  | { state: "processing" }
  | { state: "authorized" }
  | { state: "declined" }
  | { state: "voided" }
  | { state: "missing" }
  | { state: "captured"; amountGrosz: number };

export type ReconcileAction =
  | { action: "ok" }
  | { action: "to_unknown" }
  | { action: "to_authorized" }
  | { action: "to_declined" }
  | { action: "to_voided" }
  | { action: "retry_capture" }
  | { action: "retry_void" }
  | { action: "record_capture" }
  | { action: "unexpected_capture" }
  | {
      action: "mismatch";
      reason: "amount" | "ledger_unbalanced" | "captured_after_release" | "captured_before_ship" | "books_without_capture" | "provider_missing";
    };

export function ledgerState(postings: readonly LedgerPosting[]): { balanced: boolean; amountGrosz: number } {
  let debit = 0;
  let credit = 0;
  for (const posting of postings) {
    if (posting.side === "debit" && posting.account === "provider_receivable") debit += posting.amountGrosz;
    else if (posting.side === "credit" && posting.account === "sales") credit += posting.amountGrosz;
    else return { balanced: false, amountGrosz: 0 };
  }
  if (debit !== credit) return { balanced: false, amountGrosz: debit };
  return { balanced: true, amountGrosz: debit };
}

export function decide(
  payment: Payment,
  order: SaleOrder | null,
  postings: readonly LedgerPosting[],
  provider: ProviderRecord,
): ReconcileAction {
  const books = ledgerState(postings);
  const moneyRecorded = books.amountGrosz > 0 || payment.status === "captured";

  if (provider.state === "missing") {
    if (moneyRecorded) return { action: "mismatch", reason: "books_without_capture" };
    if (payment.status === "declined" || payment.status === "voided") return { action: "ok" };
    if (payment.status === "pending" || payment.status === "unknown") return { action: "to_voided" };
    return { action: "mismatch", reason: "provider_missing" };
  }

  if (provider.state === "processing") {
    if (moneyRecorded) return { action: "mismatch", reason: "books_without_capture" };
    if (payment.status === "pending") return { action: "to_unknown" };
    return { action: "ok" };
  }

  if (provider.state === "authorized") {
    if (moneyRecorded) return { action: "mismatch", reason: "books_without_capture" };
    if (payment.status === "pending" || payment.status === "unknown") return { action: "to_authorized" };
    if (payment.status === "capturing") return { action: "retry_capture" };
    if (payment.status === "authorized") return { action: "ok" };
    return { action: "retry_void" };
  }

  if (provider.state === "declined" || provider.state === "voided") {
    if (moneyRecorded) return { action: "mismatch", reason: "books_without_capture" };
    if (payment.status === "declined" || payment.status === "voided") return { action: "ok" };
    return { action: provider.state === "declined" ? "to_declined" : "to_voided" };
  }

  if (provider.amountGrosz !== payment.amountGrosz) return { action: "mismatch", reason: "amount" };
  if (!books.balanced) return { action: "mismatch", reason: "ledger_unbalanced" };
  if (books.amountGrosz > 0 && books.amountGrosz !== provider.amountGrosz) return { action: "mismatch", reason: "amount" };
  if (payment.status === "declined" || payment.status === "voided") {
    return { action: "mismatch", reason: "captured_after_release" };
  }
  if (books.amountGrosz === provider.amountGrosz && payment.status === "captured" && order?.status === "shipped") {
    return { action: "ok" };
  }
  if (payment.status === "captured") return { action: "mismatch", reason: "captured_before_ship" };
  if (payment.status === "capturing") return { action: "record_capture" };
  return { action: "unexpected_capture" };
}
