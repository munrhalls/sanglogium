import type { AuthorizeResult, SalePorts, SaleTx } from "@/features/sale/core/ports";
import { linesFrom } from "@/features/sale/commands/quote";
import { quoteLines, requestHash } from "@/features/sale/core/rules/quote";
import type { Address, LineRequest, PlaceResult, SaleOrder } from "@/features/sale/core/types/saleTypes";

type PlaceInput = {
  idempotencyKey: string;
  lines: LineRequest[];
  email: string;
  address: unknown;
  serviceId: string;
  shownTotalGrosz: number;
};

function parse(input: unknown): PlaceInput | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Record<string, unknown>;
  if (typeof body.idempotencyKey !== "string" || body.idempotencyKey.length === 0) return null;
  if (typeof body.email !== "string" || body.email.length === 0) return null;
  if (typeof body.serviceId !== "string" || body.serviceId.length === 0) return null;
  if (!Number.isInteger(body.shownTotalGrosz)) return null;
  const lines = linesFrom(input);
  if (!lines) return null;
  return {
    idempotencyKey: body.idempotencyKey,
    lines,
    email: body.email,
    address: body.address,
    serviceId: body.serviceId,
    shownTotalGrosz: body.shownTotalGrosz as number,
  };
}

async function remember(tx: SaleTx, key: string, response: PlaceResult): Promise<PlaceResult> {
  await tx.saveIdempotency(key, response);
  return response;
}

async function applyAuthorization(
  ports: SalePorts,
  order: SaleOrder,
  result: AuthorizeResult,
): Promise<PlaceResult> {
  const outcome = await ports.store.transaction(async (tx) => {
    const payment = await tx.getPayment(order.paymentId);
    if (!payment) return { response: { ok: false, error: "lines" } as PlaceResult, notify: false };
    if (payment.status === "authorized" || payment.status === "declined" || payment.status === "voided" || payment.status === "captured") {
      const saved = await tx.findIdempotency(payment.attemptKey);
      if (saved?.response) return { response: saved.response, notify: false };
    }
    if (result.status === "authorized") {
      const from = payment.status === "unknown" ? "unknown" : "pending";
      const won = await tx.compareAndSetPayment(payment.id, from, "authorized", result.providerRef);
      if (!won) {
        const saved = await tx.findIdempotency(payment.attemptKey);
        if (saved?.response) return { response: saved.response, notify: false };
        return {
          response: { ok: true, orderId: order.id, status: "confirming", totalGrosz: order.totalGrosz } as PlaceResult,
          notify: false,
        };
      }
      await tx.setOrderStatus(order.id, "confirmed");
      return {
        response: { ok: true, orderId: order.id, status: "confirmed", totalGrosz: order.totalGrosz } as PlaceResult,
        notify: true,
      };
    }
    if (result.status === "declined") {
      const from = payment.status === "unknown" ? "unknown" : "pending";
      const won = await tx.compareAndSetPayment(payment.id, from, "declined", payment.providerRef);
      if (!won) {
        const saved = await tx.findIdempotency(payment.attemptKey);
        if (saved?.response) return { response: saved.response, notify: false };
        return {
          response: { ok: true, orderId: order.id, status: "confirming", totalGrosz: order.totalGrosz } as PlaceResult,
          notify: false,
        };
      }
      for (const line of order.lines) await tx.restoreStock(line.productId, line.quantity);
      await tx.setOrderStatus(order.id, "declined");
      return {
        response: { ok: true, orderId: order.id, status: "declined", totalGrosz: order.totalGrosz } as PlaceResult,
        notify: true,
      };
    }
    const marked = await tx.compareAndSetPayment(payment.id, "pending", "unknown", payment.providerRef);
    return {
      response: { ok: true, orderId: order.id, status: "confirming", totalGrosz: order.totalGrosz } as PlaceResult,
      notify: marked,
    };
  });
  if (outcome.notify && outcome.response.ok) {
    try {
      await ports.sendResult({ email: order.email, orderId: order.id, status: outcome.response.status });
    } catch {
      // A failed email does not undo the payment or the order.
    }
  }
  await ports.store.transaction(async (tx) => {
    const payment = await tx.getPayment(order.paymentId);
    if (payment) await tx.saveIdempotency(payment.attemptKey, outcome.response);
  });
  return outcome.response;
}

export async function placeOrder(ports: SalePorts, input: unknown): Promise<PlaceResult> {
  const parsed = parse(input);
  if (!parsed) return { ok: false, error: "lines" };
  const hash = requestHash(parsed);

  const opened = await ports.store.transaction(async (tx) => {
    const existing = await tx.findIdempotency(parsed.idempotencyKey);
    if (existing) {
      if (existing.hash !== hash) return { tag: "reused" as const };
      if (existing.response) {
        if (existing.response.ok && existing.response.status === "confirming") {
          const order = await tx.getOrder(existing.response.orderId);
          if (order?.status === "confirmed" || order?.status === "shipped") {
            return { tag: "replay" as const, response: { ...existing.response, status: "confirmed" as const } };
          }
          if (order?.status === "declined" || order?.status === "cancelled") {
            return { tag: "replay" as const, response: { ...existing.response, status: "declined" as const } };
          }
        }
        return { tag: "replay" as const, response: existing.response };
      }
      return { tag: "busy" as const };
    }
    await tx.insertIdempotency({ key: parsed.idempotencyKey, hash, response: null });
    return { tag: "new" as const };
  });
  if (opened.tag === "reused") return { ok: false, error: "idempotency_key_reused" };
  if (opened.tag === "replay") return opened.response;
  if (opened.tag === "busy") return { ok: false, error: "in_progress" };

  const address = await ports.matchAddress(parsed.address);
  if (!address) {
    return ports.store.transaction((tx) => remember(tx, parsed.idempotencyKey, { ok: false, error: "address" }));
  }

  const prepared = await prepareOrder(ports, parsed, address);
  if (!("order" in prepared)) {
    return ports.store.transaction((tx) => remember(tx, parsed.idempotencyKey, prepared));
  }

  const result = await ports.authorize({
    paymentId: prepared.order.paymentId,
    amountGrosz: prepared.order.totalGrosz,
    idempotencyKey: parsed.idempotencyKey,
  });
  return applyAuthorization(ports, prepared.order, result);
}

async function prepareOrder(
  ports: SalePorts,
  parsed: PlaceInput,
  address: Address,
): Promise<{ ok: true; order: SaleOrder } | PlaceResult> {
  const ids = parsed.lines.map((line) => line.productId);
  const previewOffers = await ports.store.readOffers(ids);
  const preview = quoteLines(previewOffers, parsed.lines);
  if (!preview.ok) return { ok: false, error: preview.error };
  const options = await ports.quoteShipping(preview.quote.parcels, address);
  const chosen = options.find((option) => option.serviceId === parsed.serviceId);
  if (!chosen || !Number.isInteger(chosen.priceGrosz) || chosen.priceGrosz < 0) {
    return { ok: false, error: "shipping" };
  }

  return ports.store.transaction(async (tx) => {
    const offers = await tx.offersByIds(ids);
    const quoted = quoteLines(offers, parsed.lines);
    if (!quoted.ok) return { ok: false, error: quoted.error } as PlaceResult;
    const totalGrosz = quoted.quote.goodsGrossGrosz + chosen.priceGrosz;
    if (totalGrosz !== parsed.shownTotalGrosz) {
      return { ok: false, error: "price_changed", totalGrosz } as PlaceResult;
    }
    for (const line of quoted.quote.lines) {
      const held = await tx.decrementStock(line.productId, line.quantity);
      if (!held) {
        for (const done of quoted.quote.lines) {
          if (done === line) break;
          await tx.restoreStock(done.productId, done.quantity);
        }
        return { ok: false, error: "stock" } as PlaceResult;
      }
    }
    const orderId = ports.nextId();
    const paymentId = ports.nextId();
    const order: SaleOrder = {
      id: orderId,
      status: "confirming",
      email: parsed.email,
      address,
      lines: quoted.quote.lines,
      parcels: quoted.quote.parcels,
      serviceId: chosen.serviceId,
      goodsGrossGrosz: quoted.quote.goodsGrossGrosz,
      goodsVatGrosz: quoted.quote.goodsVatGrosz,
      shippingGrosz: chosen.priceGrosz,
      totalGrosz,
      paymentId,
    };
    await tx.insertOrder(order);
    await tx.insertPayment({
      id: paymentId,
      orderId,
      attemptKey: parsed.idempotencyKey,
      status: "pending",
      amountGrosz: totalGrosz,
      providerRef: null,
    });
    return { ok: true as const, order };
  });
}

export async function continueAuthorization(ports: SalePorts, orderId: string): Promise<PlaceResult> {
  const order = await ports.store.readOrder(orderId);
  if (!order) return { ok: false, error: "lines" };
  const payment = await ports.store.transaction((tx) => tx.getPayment(order.paymentId));
  if (!payment) return { ok: false, error: "lines" };
  if (payment.status !== "pending" && payment.status !== "unknown") {
    const saved = await ports.store.transaction((tx) => tx.findIdempotency(payment.attemptKey));
    if (saved?.response) return saved.response;
    return { ok: false, error: "in_progress" };
  }
  const result = await ports.authorize({
    paymentId: payment.id,
    amountGrosz: payment.amountGrosz,
    idempotencyKey: payment.attemptKey,
  });
  return applyAuthorization(ports, order, result);
}
