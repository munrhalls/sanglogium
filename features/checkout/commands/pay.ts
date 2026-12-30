import type { BotCheck, Ports } from "@/features/checkout/core/ports";
import type {
  Line,
  Payment,
  PayInput,
  PayResult,
  ReserveInput,
} from "@/features/checkout/core/types/order";
import { releaseOrder } from "@/features/checkout/commands/releaseOrder";
import { syncOrder } from "@/features/checkout/commands/syncOrder";
import { matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

// The buyer reads only "try again", so the reason is kept in the log.
const bankFault = (step: string, orderId: string) => (error: unknown) => {
  console.error(`pay: bank ${step} failed for ${orderId}`, error);
  return null;
};

export async function pay(
  ports: Ports & { botCheck: BotCheck },
  input: PayInput
): Promise<PayResult> {
  if (!(await ports.botCheck.verify(input.botToken))) {
    return { ok: false, reason: "bot" };
  }

  const now = ports.clock.now();
  let replaces: ReserveInput["replaces"] = null;
  if (input.sessionOrderId) {
    const open = await ports.store.orderView(input.sessionOrderId);
    // Paid, receipt not yet seen: a new purchase starts only after it.
    if (open?.state === "paid") {
      return { ok: false, reason: "paid_already", paymentId: open.stripePi ?? undefined };
    }
    // Same session and key, payment already made: its bank state answers before the catalogue.
    if (open && open.state === "awaiting_payment" && open.idemKey === input.idemKey && open.stripePi) {
      const pi = open.stripePi;
      const payment = await ports.bank.readPayment(pi).catch(bankFault("read", open.id));
      if (!payment || !matchesOrder(payment, open) || payment.currency !== "pln" || payment.amount !== open.totalGrosz) {
        return { ok: false, reason: "bank_unavailable" };
      }
      if (payment.status === "succeeded") {
        if (!(await syncOrder(ports, pi))) return { ok: false, reason: "bank_unavailable" };
        return { ok: false, reason: "paid_already", paymentId: pi };
      }
      if (payment.status === "processing" || payment.status === "requires_capture") {
        return { ok: false, reason: "processing", paymentId: pi };
      }
    }
    if(open && open.state === "awaiting_payment" && open.idemKey !== input.idemKey) {
      if (!open.stripePi) {
        replaces = { orderId: open.id, pi: null };
      } else {
        const pi = open.stripePi;
        let canceled: Payment | null = null;
        try {
          canceled = await ports.bank.cancelPayment(pi, "cancel-" + open.id);
        } catch (error) {
          canceled = bankFault("cancel", open.id)(error);
        }
        if (canceled && !matchesOrder(canceled, open)) {
          return { ok: false, reason: "bank_unavailable" };
        }
        let status: string | null = canceled?.status ?? null;
        if (status !== "canceled") {
          let payment: Payment;
          try {
            payment = await ports.bank.readPayment(pi);
          } catch (error) {
            bankFault("read", open.id)(error);
            return { ok: false, reason: "bank_unavailable" };
          }
          if (!matchesOrder(payment, open)) {
            return { ok: false, reason: "bank_unavailable" };
          }
          status = payment.status;
        }
        if (status === "canceled") {
          replaces = { orderId: open.id, pi };
        } else if (status === "succeeded") {
          if (!(await syncOrder(ports, pi))) return { ok: false, reason: "bank_unavailable" };
          return { ok: false, reason: "paid_already", paymentId: pi };
        } else if (status === "processing" || status === "requires_capture") {
          return { ok: false, reason: "processing", paymentId: pi };
        } else {
          return { ok: false, reason: "bank_unavailable" };
        }
      }
    }
  }

  const found = await ports.catalog.prices(input.lines.map((l) => l.offerId));
  const lines: Line[] = [];
  for (const l of input.lines) {
    const row = found.find((r) => r.id === l.offerId);
    if (!row || row.unitGrosz === null || !Number.isInteger(row.unitGrosz) || row.unitGrosz <= 0) {
      return { ok: false, reason: "no_price" };
    }
    lines.push({ offerId: l.offerId, qty: l.qty, title: row.title, unitGrosz: row.unitGrosz });
  }

  const sorted = [...input.lines].sort((a, b) =>
    a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0
  );
  const hashed = JSON.stringify({
    lines: sorted.map((l) => [l.offerId, l.qty]),
    email: input.email,
    name: input.name,
    phone: input.phone,
    shipTo: input.shipTo,
    ship: input.ship,
    expectedTotal: input.expectedTotal,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hashed));
  const requestHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  const request: ReserveInput = {
    idemKey: input.idemKey,
    requestHash,
    ipHash: input.ipHash,
    lines,
    email: input.email,
    name: input.name,
    phone: input.phone,
    shipTo: input.shipTo,
    shipMethod: input.ship.method,
    shipGrosz: input.ship.grosz,
    expectedTotal: input.expectedTotal,
    replaces,
    now,
  };
  let result = await ports.store.reserve(request);
  if (!result.ok && result.reason === "held" && result.ended && result.ended.length > 0) {
    for (const id of result.ended) {
      // One that can't be released keeps its units; the second reserve gives the answer.
      await releaseOrder(ports, id).catch((error) => console.error("release " + id, error));
    }
    result = await ports.store.reserve(request);
  }
  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      ...(result.total !== undefined && { total: result.total }),
      ...(result.heldUntil !== undefined && { heldUntil: result.heldUntil }),
    };
  }

  const order = await ports.store.orderView(result.orderId);
  if (!order) throw new Error("no order " + result.orderId);
  let secret: string;
  let paymentId: string;
  if (!order.stripePi) {
    const payment = await ports.bank
      .createPayment({
        amount: order.totalGrosz,
        metadata: {
          order_id: order.id,
          lines: order.lines.map((l) => l.offerId + ":" + l.qty + ":" + l.unitGrosz).join(","),
          ship: input.ship.method + ":" + input.ship.grosz,
          ship_to: JSON.stringify(input.shipTo),
        },
        shipping: { name: input.name, phone: input.phone, address: input.shipTo },
        receiptEmail: input.email,
        idempotencyKey: order.id,
      })
      .catch(bankFault("create", order.id));
    if (!payment) {
      // No payment was saved, so nothing can be paid: free the units now. The retry makes a
      // new order with a new key, past Stripe's cached answer to this one.
      await ports.store.markExpired(order.id, now, null);
      return { ok: false, reason: "bank_unavailable" };
    }
    if (!payment.id?.trim() || !matchesOrder(payment, order) || payment.currency !== "pln" || payment.amount !== order.totalGrosz) {
      return { ok: false, reason: "bank_unavailable" };
    }
    if (!(await ports.store.attachPi(order.id, payment.id))) {
      return { ok: false, reason: "bank_unavailable" };
    }
    secret = payment.clientSecret;
    paymentId = payment.id;
  } else {
    const payment = await ports.bank.readPayment(order.stripePi).catch(bankFault("read", order.id));
    if (!payment) return { ok: false, reason: "bank_unavailable" };
    const sameOrder = input.sessionOrderId === order.id && matchesOrder(payment, order) && payment.currency === "pln" && payment.amount === order.totalGrosz;
    if (payment.status === "processing") return { ok: false, reason: "processing", ...(sameOrder && { paymentId: order.stripePi }) };
    if (payment.status === "succeeded") {
      if (!(await syncOrder(ports, order.stripePi))) return { ok: false, reason: "bank_unavailable" };
      return { ok: false, reason: "paid_already", paymentId: order.stripePi };
    }
    if (payment.status === "canceled") {
      await releaseOrder(ports, order.id);
      return { ok: false, reason: "bank_unavailable" };
    }
    if (payment.status === "requires_capture") return { ok: false, reason: "processing", ...(sameOrder && { paymentId: order.stripePi }) };
    if (!matchesOrder(payment, order) || payment.currency !== "pln" || payment.amount !== order.totalGrosz) {
      return { ok: false, reason: "bank_unavailable" };
    }
    secret = payment.clientSecret;
    paymentId = payment.id;
  }

  if (!secret.trim()) return { ok: false, reason: "bank_unavailable" };

  return {
    ok: true,
    orderId: order.id,
    total: order.totalGrosz,
    clientSecret: secret,
    holdUntil: order.holdUntil,
    paymentId,
  };
}
