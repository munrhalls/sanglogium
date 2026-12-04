import type { SalePorts } from "@/features/sale/core/ports";
import type { LedgerPosting } from "@/features/sale/core/types/saleTypes";

export type ShipResult =
  | { ok: true; orderId: string; totalGrosz: number; postings: LedgerPosting[] }
  | { ok: false; error: "missing" | "not_authorized" | "unknown" };

function balanced(amountGrosz: number, paymentId: string, nextId: () => string): LedgerPosting[] {
  return [
    { id: nextId(), paymentId, account: "provider_receivable", side: "debit", amountGrosz },
    { id: nextId(), paymentId, account: "sales", side: "credit", amountGrosz },
  ];
}

export async function shipOrder(ports: SalePorts, orderId: string): Promise<ShipResult> {
  const opened = await ports.store.transaction(async (tx) => {
    const order = await tx.getOrder(orderId);
    if (!order) return { tag: "missing" as const };
    const payment = await tx.getPayment(order.paymentId);
    if (!payment) return { tag: "missing" as const };
    if (payment.status === "captured" || order.status === "shipped") {
      const postings = await tx.ledgerForPayment(payment.id);
      return { tag: "done" as const, order, postings };
    }
    if (payment.status === "capturing") return { tag: "capturing" as const, order, payment };
    if (order.status !== "confirmed" || payment.status !== "authorized") return { tag: "not_authorized" as const };
    const won = await tx.compareAndSetPayment(payment.id, "authorized", "capturing", payment.providerRef);
    if (!won) return { tag: "not_authorized" as const };
    return { tag: "ready" as const, order, payment };
  });

  if (opened.tag === "missing") return { ok: false, error: "missing" };
  if (opened.tag === "not_authorized") return { ok: false, error: "not_authorized" };
  if (opened.tag === "done") {
    return { ok: true, orderId: opened.order.id, totalGrosz: opened.order.totalGrosz, postings: opened.postings };
  }

  const payment = opened.payment;
  const captured = await ports.capture({
    paymentId: payment.id,
    amountGrosz: payment.amountGrosz,
    idempotencyKey: `${payment.attemptKey}:capture`,
  });
  if (captured.status === "unknown") return { ok: false, error: "unknown" };

  return ports.store.transaction(async (tx) => {
    const current = await tx.getPayment(payment.id);
    if (!current) return { ok: false, error: "missing" } as ShipResult;
    const won = await tx.compareAndSetPayment(current.id, "capturing", "captured", captured.providerRef);
    if (!won) {
      const postings = await tx.ledgerForPayment(current.id);
      return { ok: true, orderId, totalGrosz: current.amountGrosz, postings } as ShipResult;
    }
    const postings = balanced(current.amountGrosz, current.id, ports.nextId);
    await tx.insertLedger(postings);
    await tx.setOrderStatus(orderId, "shipped");
    return { ok: true, orderId, totalGrosz: current.amountGrosz, postings } as ShipResult;
  });
}

export async function releaseOrder(ports: SalePorts, orderId: string): Promise<{ ok: true } | { ok: false; error: "missing" | "captured" | "unknown" }> {
  const opened = await ports.store.transaction(async (tx) => {
    const order = await tx.getOrder(orderId);
    if (!order) return { tag: "missing" as const };
    const payment = await tx.getPayment(order.paymentId);
    if (!payment) return { tag: "missing" as const };
    if (payment.status === "captured" || order.status === "shipped") return { tag: "captured" as const };
    if (payment.status === "voided" || payment.status === "declined" || order.status === "cancelled" || order.status === "declined") {
      return { tag: "done" as const };
    }
    return { tag: "ready" as const, order, payment };
  });
  if (opened.tag === "missing") return { ok: false, error: "missing" };
  if (opened.tag === "captured") return { ok: false, error: "captured" };
  if (opened.tag === "done") return { ok: true };

  const voided = await ports.voidHold({
    paymentId: opened.payment.id,
    idempotencyKey: `${opened.payment.attemptKey}:void`,
  });
  if (voided === "unknown") return { ok: false, error: "unknown" };

  await ports.store.transaction(async (tx) => {
    const payment = await tx.getPayment(opened.payment.id);
    if (!payment || payment.status === "voided" || payment.status === "declined" || payment.status === "captured") return;
    const won = await tx.compareAndSetPayment(payment.id, payment.status, "voided", payment.providerRef);
    if (!won) return;
    for (const line of opened.order.lines) await tx.restoreStock(line.productId, line.quantity);
    await tx.setOrderStatus(opened.order.id, "cancelled");
  });
  return { ok: true };
}
