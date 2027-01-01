import type { BotCheck, Ports } from "@/features/checkout/core/ports";
import type {
  Line,
  OrderView,
  Payment,
  PayInput,
  PayResult,
  ReserveInput,
} from "@/features/checkout/core/types/order";
import { releaseOrder } from "@/features/checkout/commands/releaseOrder";
import { stopPayment } from "@/features/checkout/commands/stopPayment";
import { syncOrder } from "@/features/checkout/commands/syncOrder";
import { paysFor } from "@/features/checkout/core/rules/paymentMatch";

// The buyer reads only "try again", so the reason is kept in the log.
const bankFault = (step: string, orderId: string) => (error: unknown) => {
  console.error(`pay: bank ${step} failed for ${orderId}`, error);
  return null;
};

type Refused = Extract<PayResult, { ok: false }>;

const BANK_UNAVAILABLE: Refused = { ok: false, reason: "bank_unavailable" };

// A payment that went through, or still may, ends this Pay with its own answer. Null: it can still be paid or replaced.
async function underway(ports: Ports, paymentId: string, status: Payment["status"]): Promise<Refused | null> {
  if (status === "succeeded") {
    if (!(await syncOrder(ports, paymentId))) return BANK_UNAVAILABLE;
    return { ok: false, reason: "paid_already", paymentId };
  }
  if (status === "processing" || status === "requires_capture") return { ok: false, reason: "processing", paymentId };
  return null;
}

// What the session's earlier order means for this Pay: an answer that ends it, or the order the new one replaces.
async function settleEarlierOrder(
  ports: Ports,
  input: PayInput
): Promise<{ answer: Refused } | { replaces: ReserveInput["replaces"] }> {
  const open = input.sessionOrderId ? await ports.store.orderView(input.sessionOrderId) : null;
  // Paid, receipt not yet seen: a new purchase starts only after it.
  if (open?.state === "paid") {
    return { answer: { ok: false, reason: "paid_already", paymentId: open.stripePi ?? undefined } };
  }
  if (open?.state !== "awaiting_payment") return { replaces: null };

  const pi = open.stripePi;
  if (open.idemKey === input.idemKey) {
    if (!pi) return { replaces: null };
    // Same session and key, payment already made: its bank state answers before the catalogue.
    const payment = await ports.bank.readPayment(pi).catch(bankFault("read", open.id));
    if (!payment || !paysFor(payment, open)) return { answer: BANK_UNAVAILABLE };
    const answer = await underway(ports, pi, payment.status);
    return answer ? { answer } : { replaces: null };
  }

  if (!pi) return { replaces: { orderId: open.id, pi: null } };
  const status = await stopPayment(ports.bank, open, pi, (step, error) => bankFault(step, open.id)(error));
  if (status === "canceled") return { replaces: { orderId: open.id, pi } };
  return { answer: (status && (await underway(ports, pi, status))) || BANK_UNAVAILABLE };
}

// The same request always gives the same print, whatever the order of its lines.
async function fingerprint(input: PayInput): Promise<string> {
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
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The order's payment, ready for the buyer's card: a new one, or the one made by an earlier try.
async function openPayment(
  ports: Ports,
  input: PayInput,
  order: OrderView,
  now: number
): Promise<Refused | { ok: true; payment: Payment }> {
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
      return BANK_UNAVAILABLE;
    }
    if (!payment.id?.trim() || !paysFor(payment, order)) {
      return BANK_UNAVAILABLE;
    }
    if (!(await ports.store.attachPi(order.id, payment.id))) {
      return BANK_UNAVAILABLE;
    }
    return { ok: true, payment };
  }

  const payment = await ports.bank.readPayment(order.stripePi).catch(bankFault("read", order.id));
  if (!payment) return BANK_UNAVAILABLE;
  const answer = await underway(ports, order.stripePi, payment.status);
  // Only the session that holds this order may open a payment that is still processing.
  if (answer?.reason === "processing" && !(input.sessionOrderId === order.id && paysFor(payment, order))) {
    return { ok: false, reason: "processing" };
  }
  if (answer) return answer;
  if (payment.status === "canceled") {
    await releaseOrder(ports, order.id);
    return BANK_UNAVAILABLE;
  }
  return paysFor(payment, order) ? { ok: true, payment } : BANK_UNAVAILABLE;
}

export async function pay(
  ports: Ports & { botCheck: BotCheck },
  input: PayInput
): Promise<PayResult> {
  if (!(await ports.botCheck.verify(input.botToken))) {
    return { ok: false, reason: "bot" };
  }

  const now = ports.clock.now();
  const earlier = await settleEarlierOrder(ports, input);
  if ("answer" in earlier) return earlier.answer;

  const found = await ports.catalog.prices(input.lines.map((l) => l.offerId));
  const lines: Line[] = [];
  for (const l of input.lines) {
    const row = found.find((r) => r.id === l.offerId);
    if (!row || row.unitGrosz === null || !Number.isInteger(row.unitGrosz) || row.unitGrosz <= 0) {
      return { ok: false, reason: "no_price" };
    }
    lines.push({ offerId: l.offerId, qty: l.qty, title: row.title, unitGrosz: row.unitGrosz });
  }

  const request: ReserveInput = {
    idemKey: input.idemKey,
    requestHash: await fingerprint(input),
    ipHash: input.ipHash,
    lines,
    email: input.email,
    name: input.name,
    phone: input.phone,
    shipTo: input.shipTo,
    shipMethod: input.ship.method,
    shipGrosz: input.ship.grosz,
    expectedTotal: input.expectedTotal,
    replaces: earlier.replaces,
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
  const opened = await openPayment(ports, input, order, now);
  if (!opened.ok) return opened;
  const { payment } = opened;
  if (!payment.clientSecret.trim()) return BANK_UNAVAILABLE;

  return {
    ok: true,
    orderId: order.id,
    total: order.totalGrosz,
    clientSecret: payment.clientSecret,
    holdUntil: order.holdUntil,
    paymentId: payment.id,
  };
}
