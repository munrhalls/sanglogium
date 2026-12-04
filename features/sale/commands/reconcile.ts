import type { Finding, SalePorts, SaleTx } from "@/features/sale/core/ports";
import { canOrder, canPay, canRepairCapture, decide, type ProviderRecord, type ReconcileAction } from "@/features/sale/core/rules/machines";
import type { LedgerPosting, Payment, SaleOrder } from "@/features/sale/core/types/saleTypes";

type Loaded = { payment: Payment; order: SaleOrder | null; postings: LedgerPosting[] };

async function load(tx: SaleTx, paymentId: string): Promise<Loaded | null> {
  const payment = await tx.getPayment(paymentId);
  if (!payment) return null;
  const order = await tx.getOrder(payment.orderId);
  const postings = await tx.ledgerForPayment(payment.id);
  return { payment, order, postings };
}

function capturePostings(amountGrosz: number, paymentId: string, nextId: () => string): LedgerPosting[] {
  return [
    { id: nextId(), paymentId, account: "provider_receivable", side: "debit", amountGrosz },
    { id: nextId(), paymentId, account: "sales", side: "credit", amountGrosz },
  ];
}

async function applyLocal(tx: SaleTx, ports: SalePorts, loaded: Loaded, action: ReconcileAction): Promise<{ finding: Finding | null; notify: boolean }> {
  const { payment, order } = loaded;
  if (action.action === "ok" || action.action === "retry_capture" || action.action === "retry_void") return { finding: null, notify: false };
  if (action.action === "mismatch") return { finding: { paymentId: payment.id, reason: action.reason }, notify: false };
  if (action.action === "to_unknown") {
    await tx.compareAndSetPayment(payment.id, "pending", "unknown", payment.providerRef);
    return { finding: null, notify: false };
  }
  if (action.action === "to_authorized") {
    if (!canPay(payment.status, "authorized")) return { finding: null, notify: false };
    const won = await tx.compareAndSetPayment(payment.id, payment.status, "authorized", payment.providerRef);
    if (won && order && canOrder(order.status, "confirmed")) {
      await tx.setOrderStatus(order.id, "confirmed");
      await tx.saveIdempotency(payment.attemptKey, {
        ok: true,
        orderId: order.id,
        status: "confirmed",
        totalGrosz: order.totalGrosz,
      });
    }
    return { finding: null, notify: won };
  }
  if (action.action === "to_declined" || action.action === "to_voided") {
    const paymentTo = action.action === "to_declined" ? "declined" : "voided";
    const orderTo = paymentTo === "declined" ? "declined" : "cancelled";
    if (!canPay(payment.status, paymentTo)) return { finding: null, notify: false };
    const won = await tx.compareAndSetPayment(payment.id, payment.status, paymentTo, payment.providerRef);
    if (!won || !order) return { finding: null, notify: false };
    for (const line of order.lines) await tx.restoreStock(line.productId, line.quantity);
    if (canOrder(order.status, orderTo)) await tx.setOrderStatus(order.id, orderTo);
    return { finding: null, notify: false };
  }
  const shipIt = action.action === "record_capture";
  if (payment.status !== "captured") {
    if (!canRepairCapture(payment.status)) return { finding: { paymentId: payment.id, reason: "amount" }, notify: false };
    const won = await tx.compareAndSetPayment(payment.id, payment.status, "captured", payment.providerRef);
    if (!won) {
      const current = await tx.getPayment(payment.id);
      if (current?.status !== "captured") return { finding: { paymentId: payment.id, reason: "amount" }, notify: false };
    }
  }
  await tx.insertLedgerIfEmpty(payment.id, capturePostings(payment.amountGrosz, payment.id, ports.nextId));
  if (shipIt && order && order.status !== "shipped" && canOrder(order.status, "shipped")) {
    await tx.setOrderStatus(order.id, "shipped");
  }
  if (!shipIt) return { finding: { paymentId: payment.id, reason: "captured_before_ship" }, notify: false };
  return { finding: null, notify: false };
}

export async function applyProviderRecord(ports: SalePorts, paymentId: string, provider: ProviderRecord): Promise<Finding | null | "missing"> {
  const first = await ports.store.transaction(async (tx) => {
    const loaded = await load(tx, paymentId);
    if (!loaded) return { kind: "gone" as const };
    const action = decide(loaded.payment, loaded.order, loaded.postings, provider);
    if (action.action === "retry_capture" || action.action === "retry_void") {
      return { kind: "retry" as const, action: action.action, payment: loaded.payment };
    }
    const applied = await applyLocal(tx, ports, loaded, action);
    return { kind: "done" as const, finding: applied.finding, notify: applied.notify, loaded };
  });
  if (first.kind === "gone") return "missing";
  if (first.kind === "done") {
    if (first.notify && first.loaded.order) {
      try {
        await ports.sendResult({ email: first.loaded.order.email, orderId: first.loaded.order.id, status: "confirmed" });
      } catch {
        // A failed email does not undo the payment or the order.
      }
    }
    return first.finding;
  }
  if (first.action === "retry_void") {
    const voided = await ports.voidHold({ paymentId: first.payment.id, idempotencyKey: `${first.payment.attemptKey}:void` });
    return voided === "unknown" ? { paymentId, reason: "hold_left_open" } : null;
  }
  const captured = await ports.capture({
    paymentId: first.payment.id,
    amountGrosz: first.payment.amountGrosz,
    idempotencyKey: `${first.payment.attemptKey}:capture`,
  });
  if (captured.status === "unknown") return { paymentId, reason: "capture_unknown" };
  return ports.store.transaction(async (tx) => {
    const loaded = await load(tx, paymentId);
    if (!loaded) return null;
    const applied = await applyLocal(tx, ports, loaded, { action: "record_capture" });
    return applied.finding;
  });
}

export async function reconcile(ports: SalePorts): Promise<Finding[]> {
  const payments = await ports.store.listPayments();
  const findings: Finding[] = [];
  for (const payment of payments) {
    const provider = await ports.readProvider({ paymentId: payment.id, providerRef: payment.providerRef });
    const finding = await applyProviderRecord(ports, payment.id, provider);
    if (finding && finding !== "missing") findings.push(finding);
  }
  await ports.store.replaceFindings(findings);
  return findings;
}
