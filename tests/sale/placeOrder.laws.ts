import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { createMemoryStore } from "@/features/sale/adapters/memory/store";
import { applyProviderEvent } from "@/features/sale/commands/applyProviderEvent";
import { continueAuthorization, placeOrder } from "@/features/sale/commands/placeOrder";
import { quoteCart, shippingOptions } from "@/features/sale/commands/quote";
import { releaseOrder, shipOrder } from "@/features/sale/commands/shipOrder";
import { signPayload } from "@/features/sale/core/rules/signature";
import type { ShippingOption } from "@/features/sale/core/types/saleTypes";
import { assertCapture, body, goodsGrosz, offer, orderOf, portsFor, totalGrosz, vatGrosz } from "@/tests/sale/fixture.laws.ts";

test("included VAT and charged total use integer gross prices", async () => {
  const store = createMemoryStore([offer(2)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const result = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(result.status, "confirmed");
  assert.equal(result.totalGrosz, totalGrosz);
  const order = await store.readOrder(result.orderId);
  assert.equal(order?.goodsGrossGrosz, goodsGrosz);
  assert.equal(order?.goodsVatGrosz, vatGrosz);
  assert.equal(order?.totalGrosz, totalGrosz);
  assert.equal(order?.lines[0].title, "HD 600");
  assert.equal(order?.lines[0].unitPriceGrosz, goodsGrosz);
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("the same attempt holds stock once and returns the same order", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const first = orderOf(await placeOrder(ports, body("k1")));
  const second = await placeOrder(ports, body("k1"));
  assert.deepEqual(second, { ok: true, ...first });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("the same key with a different body is rejected", async () => {
  const store = createMemoryStore([offer(2)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  await placeOrder(ports, body("k1"));
  const reused = await placeOrder(ports, { ...body("k1"), email: "other@example.com" });
  assert.deepEqual(reused, { ok: false, error: "idempotency_key_reused" });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
});

test("two buyers and one unit: one confirmation, stock ends at zero", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const [a, b] = await Promise.all([placeOrder(ports, body("a")), placeOrder(ports, body("b"))]);
  const confirmed = [a, b].filter((result) => result.ok && result.status === "confirmed");
  const refused = [a, b].filter((result) => !result.ok && result.error === "stock");
  assert.equal(confirmed.length, 1);
  assert.equal(refused.length, 1);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a timeout keeps the order unconfirmed, holds the stock, and writes no ledger", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "unknown" }));
  const result = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(result.status, "confirming");
  assert.equal(result.totalGrosz, totalGrosz);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
  const order = await store.readOrder(result.orderId);
  assert.equal(order?.status, "confirming");
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("asking the provider again after a timeout confirms once and does not hold stock twice", async () => {
  const store = createMemoryStore([offer(1)]);
  let calls = 0;
  const ports = portsFor(store, async () => {
    calls += 1;
    return calls === 1 ? { status: "unknown" } : { status: "authorized", providerRef: "pi_1" };
  });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const continued = orderOf(await continueAuthorization(ports, placed.orderId));
  assert.equal(continued.status, "confirmed");
  assert.equal(continued.orderId, placed.orderId);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
  const again = orderOf(await continueAuthorization(ports, placed.orderId));
  assert.deepEqual(again, continued);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a decline restores the stock and writes no ledger", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "declined" }));
  const result = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(result.status, "declined");
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
  const order = await store.readOrder(result.orderId);
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("a shown total that is not the recomputed total creates no order", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const result = await placeOrder(ports, body("k1", 100));
  assert.deepEqual(result, { ok: false, error: "price_changed", totalGrosz });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
});

test("a shipping price the shopper was not shown creates no order", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }), {
    async quoteShipping(): Promise<ShippingOption[]> {
      return [{ serviceId: "courier", label: "Courier", priceGrosz: 9900 }];
    },
  });
  const result = await placeOrder(ports, body("k1"));
  assert.deepEqual(result, { ok: false, error: "price_changed", totalGrosz: goodsGrosz + 9900 });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
});

test("a later catalog title does not rewrite the order", async () => {
  const store = createMemoryStore([offer(1, "HD 600")]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const result = orderOf(await placeOrder(ports, body("k1")));
  store.editOffer("p1", { title: "HD 800", priceGrosz: 99999 });
  const order = await store.readOrder(result.orderId);
  assert.equal(order?.lines[0].title, "HD 600");
  assert.equal(order?.lines[0].unitPriceGrosz, goodsGrosz);
  assert.equal(order?.totalGrosz, totalGrosz);
});

test("ship writes one balanced ledger for the order total, and a second ship does not write another", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const shipped = await shipOrder(ports, placed.orderId);
  assert.equal(shipped.ok, true);
  if (!shipped.ok) throw new Error("ship failed");
  assertCapture(shipped.postings, totalGrosz);
  const again = await shipOrder(ports, placed.orderId);
  assert.equal(again.ok, true);
  if (!again.ok) throw new Error("second ship failed");
  assertCapture(again.postings, totalGrosz);
  const order = await store.readOrder(placed.orderId);
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
});

test("ship before confirmation writes no ledger", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "unknown" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const shipped = await shipOrder(ports, placed.orderId);
  assert.deepEqual(shipped, { ok: false, error: "not_authorized" });
  const order = await store.readOrder(placed.orderId);
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a failed email leaves a confirmed order in place", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }), {
    async sendResult() {
      throw new Error("smtp down");
    },
  });
  const result = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(result.status, "confirmed");
  assert.equal((await store.readOrder(result.orderId))?.status, "confirmed");
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
  assert.equal((await store.readLedger((await store.readOrder(result.orderId))!.paymentId)).length, 0);
});

test("a bad signature does nothing, and a signed capture before ship is booked but not shipped", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const order = await store.readOrder(placed.orderId);
  const payload = JSON.stringify({
    eventId: "evt_1",
    paymentId: order!.paymentId,
    name: "captured",
    providerRef: "cap",
    amountGrosz: totalGrosz,
  });
  const forged = await applyProviderEvent(ports, { payload, signature: "00" });
  assert.deepEqual(forged, { ok: false, error: "signature" });
  const early = await applyProviderEvent(ports, { payload, signature: signPayload("secret", payload) });
  assert.equal(early.ok, true);
  assert.equal((await store.readOrder(placed.orderId))?.status, "confirmed");
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
  const replay = await applyProviderEvent(ports, { payload, signature: signPayload("secret", payload) });
  assert.deepEqual(replay, { ok: true, applied: false });
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
  const signedDecline = JSON.stringify({ eventId: "evt_2", paymentId: order!.paymentId, name: "declined", providerRef: null });
  const swapped = await applyProviderEvent(ports, { payload: signedDecline, signature: signPayload("secret", payload) });
  assert.deepEqual(swapped, { ok: false, error: "signature" });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a good signature is the HMAC of the payload, and a flipped payload does not match", () => {
  const mac = createHmac("sha256", "secret").update("payload").digest("hex");
  assert.equal(signPayload("secret", "payload"), mac);
  assert.notEqual(signPayload("secret", "payload"), createHmac("sha256", "secret").update("payloadx").digest("hex"));
});

test("releasing an unshipped order returns the stock and a later ship writes no ledger", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.deepEqual(await releaseOrder(ports, placed.orderId), { ok: true });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
  assert.deepEqual(await shipOrder(ports, placed.orderId), { ok: false, error: "not_authorized" });
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "cancelled");
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("an order with two VAT rates is refused", async () => {
  const store = createMemoryStore([
    offer(2),
    { ...offer(2), productId: "p2", vatBps: 800, priceGrosz: 5000, title: "Cable" },
  ]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const result = await placeOrder(ports, {
    ...body("k1", 17300),
    lines: [
      { productId: "p1", quantity: 1 },
      { productId: "p2", quantity: 1 },
    ],
  });
  assert.deepEqual(result, { ok: false, error: "vat" });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 2);
  assert.equal((await store.readOffers(["p2"]))[0].stock, 2);
});

test("a repeated decline returns the stock once", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "unknown" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const order = await store.readOrder(placed.orderId);
  const payload = JSON.stringify({ eventId: "evt_decline", paymentId: order!.paymentId, name: "declined", providerRef: null });
  const signature = signPayload("secret", payload);
  assert.equal((await applyProviderEvent(ports, { payload, signature })).ok, true);
  const again = await applyProviderEvent(ports, { payload, signature });
  assert.deepEqual(again, { ok: true, applied: false });
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("a bad address never asks Stripe and never holds stock", async () => {
  const store = createMemoryStore([offer(1)]);
  let auths = 0;
  let courier = 0;
  const ports = portsFor(store, async () => {
    auths += 1;
    return { status: "authorized", providerRef: "pi_1" };
  });
  ports.matchAddress = async () => null;
  ports.quoteShipping = async () => {
    courier += 1;
    return [{ serviceId: "courier", label: "Courier", priceGrosz: 1700 }];
  };
  const options = await shippingOptions(ports, { lines: [{ productId: "p1", quantity: 1 }], address: { line1: "nope" } });
  assert.deepEqual(options, { ok: false, error: "address" });
  const result = await placeOrder(ports, body("k1"));
  assert.deepEqual(result, { ok: false, error: "address" });
  assert.equal(auths, 0);
  assert.equal(courier, 0);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
});

test("a signed body that is not an event changes nothing", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const payload = "not-an-event";
  const result = await applyProviderEvent(ports, { payload, signature: signPayload("secret", payload) });
  assert.deepEqual(result, { ok: false, error: "body" });
  assert.equal((await store.readOrder(placed.orderId))?.status, "confirmed");
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("the basket quotes tax and parcels without calling the courier or holding stock", async () => {
  const store = createMemoryStore([offer(1)]);
  let courier = 0;
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }));
  ports.quoteShipping = async () => {
    courier += 1;
    return [{ serviceId: "courier", label: "Courier", priceGrosz: 1700 }];
  };
  const quoted = await quoteCart(ports, { lines: [{ productId: "p1", quantity: 1 }] });
  if (!quoted.ok) throw new Error(quoted.error);
  assert.equal(quoted.quote.goodsGrossGrosz, goodsGrosz);
  assert.equal(quoted.quote.goodsVatGrosz, vatGrosz);
  assert.equal(quoted.quote.lines[0].unitPriceGrosz, goodsGrosz);
  assert.equal(quoted.quote.parcels.length, 1);
  assert.equal(courier, 0);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
});

test("from basket to ledger the courier is asked twice and Stripe once", async () => {
  const store = createMemoryStore([offer(1)]);
  let courier = 0;
  let auths = 0;
  const ports = portsFor(store, async () => {
    auths += 1;
    return { status: "authorized", providerRef: "pi_1" };
  });
  ports.quoteShipping = async () => {
    courier += 1;
    return [{ serviceId: "courier", label: "Courier", priceGrosz: 1700 }];
  };
  const quoted = await quoteCart(ports, { lines: [{ productId: "p1", quantity: 1 }] });
  if (!quoted.ok) throw new Error(quoted.error);
  const options = await shippingOptions(ports, { lines: [{ productId: "p1", quantity: 1 }], address: { line1: "Dluga 1" } });
  if (!options.ok) throw new Error(options.error);
  assert.equal(courier, 1);
  const placed = orderOf(await placeOrder(ports, body("k1", options.goodsGrossGrosz + options.options[0].priceGrosz)));
  assert.equal(placed.status, "confirmed");
  assert.equal(placed.totalGrosz, totalGrosz);
  assert.equal(courier, 2);
  assert.equal(auths, 1);
  const shipped = await shipOrder(ports, placed.orderId);
  if (!shipped.ok) throw new Error(shipped.error);
  assertCapture(shipped.postings, totalGrosz);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "shipped");
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});
