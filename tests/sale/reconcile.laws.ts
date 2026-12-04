import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryStore } from "@/features/sale/adapters/memory/store";
import { placeOrder } from "@/features/sale/commands/placeOrder";
import { reconcile } from "@/features/sale/commands/reconcile";
import { releaseOrder, shipOrder } from "@/features/sale/commands/shipOrder";
import type { ProviderRecord } from "@/features/sale/core/rules/machines";
import { assertCapture, body, offer, orderOf, portsFor, reasons, totalGrosz } from "@/tests/sale/fixture.laws.ts";

function withProvider(store: ReturnType<typeof createMemoryStore>, authorize: () => Promise<{ status: "authorized"; providerRef: string } | { status: "unknown" } | { status: "declined" }>, provider: ProviderRecord, capture?: (input: { paymentId: string; amountGrosz: number; idempotencyKey: string }) => Promise<{ status: "captured"; providerRef: string } | { status: "unknown" }>) {
  return portsFor(store, authorize, {
    async readProvider() {
      return provider;
    },
    ...(capture ? { capture } : {}),
  });
}

test("a capture Stripe has and the ledger does not is written once", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = withProvider(store, async () => ({ status: "authorized", providerRef: "pi_1" }), { state: "captured", amountGrosz: totalGrosz }, async () => ({ status: "unknown" }));
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const stalled = await shipOrder(ports, placed.orderId);
  assert.deepEqual(stalled, { ok: false, error: "unknown" });
  const first = await reconcile(ports);
  assert.deepEqual(reasons(first), []);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "shipped");
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
  const second = await reconcile(ports);
  assert.deepEqual(reasons(second), []);
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
});

test("a Stripe amount that is not the order amount is kept as a finding and writes nothing", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = withProvider(store, async () => ({ status: "authorized", providerRef: "pi_1" }), { state: "captured", amountGrosz: 1 });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  const findings = await reconcile(ports);
  assert.deepEqual(reasons(findings), ["amount"]);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "confirmed");
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a capture after the stock was released is not booked", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = withProvider(store, async () => ({ status: "authorized", providerRef: "pi_1" }), { state: "captured", amountGrosz: totalGrosz });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.deepEqual(await releaseOrder(ports, placed.orderId), { ok: true });
  const findings = await reconcile(ports);
  assert.deepEqual(reasons(findings), ["captured_after_release"]);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
  const order = await store.readOrder(placed.orderId);
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("a lost authorization is confirmed from Stripe and still takes no money", async () => {
  const store = createMemoryStore([offer(1)]);
  const sent: string[] = [];
  const ports = portsFor(store, async () => ({ status: "unknown" }), {
    async readProvider() {
      return { state: "authorized" };
    },
    async sendResult(input) {
      sent.push(input.status);
    },
  });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(placed.status, "confirming");
  assert.deepEqual(reasons(await reconcile(ports)), []);
  assert.deepEqual(sent.filter((status) => status === "confirmed"), ["confirmed"]);
  await reconcile(ports);
  assert.deepEqual(sent.filter((status) => status === "confirmed"), ["confirmed"]);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "confirmed");
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 0);
});

test("a capture call Stripe did not receive is sent again with the same key, then booked once", async () => {
  const store = createMemoryStore([offer(1)]);
  const keys: string[] = [];
  const ports = portsFor(store, async () => ({ status: "authorized", providerRef: "pi_1" }), {
    async readProvider() {
      return { state: "authorized" };
    },
    async capture(input) {
      keys.push(input.idempotencyKey);
      return { status: "captured", providerRef: "cap_1" };
    },
  });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  await shipOrder({ ...ports, capture: async () => ({ status: "unknown" }) }, placed.orderId);
  assert.deepEqual(reasons(await reconcile(ports)), []);
  assert.deepEqual(keys, ["k1:capture"]);
  const order = await store.readOrder(placed.orderId);
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
});

test("a capture Stripe has before we asked to ship is booked and the order stays unshipped", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = withProvider(store, async () => ({ status: "authorized", providerRef: "pi_1" }), { state: "captured", amountGrosz: totalGrosz });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.deepEqual(reasons(await reconcile(ports)), ["captured_before_ship"]);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "confirmed");
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
  assert.deepEqual(reasons(await reconcile(ports)), ["captured_before_ship"]);
  assertCapture(await store.readLedger(order!.paymentId), totalGrosz);
});

test("a resolved hold is what a replay of the same attempt returns", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "unknown" }), {
    async readProvider() {
      return { state: "authorized" };
    },
  });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(placed.status, "confirming");
  await reconcile(ports);
  const replay = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(replay.status, "confirmed");
  assert.equal(replay.orderId, placed.orderId);
  assert.equal(replay.totalGrosz, totalGrosz);
});

test("a hold Stripe has no record of gives the stock back", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = portsFor(store, async () => ({ status: "unknown" }), {
    async readProvider() {
      return { state: "missing" };
    },
  });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  assert.equal(placed.status, "confirming");
  assert.deepEqual(reasons(await reconcile(ports)), []);
  assert.equal((await store.readOffers(["p1"]))[0].stock, 1);
  const order = await store.readOrder(placed.orderId);
  assert.equal(order?.status, "cancelled");
  assert.equal((await store.readLedger(order!.paymentId)).length, 0);
});

test("an unbalanced ledger is a finding and the original rows stay", async () => {
  const store = createMemoryStore([offer(1)]);
  const ports = withProvider(store, async () => ({ status: "authorized", providerRef: "pi_1" }), { state: "captured", amountGrosz: totalGrosz });
  const placed = orderOf(await placeOrder(ports, body("k1")));
  await shipOrder(ports, placed.orderId);
  const order = await store.readOrder(placed.orderId);
  await store.transaction(async (tx) => {
    await tx.insertLedger([
      { id: "bad", paymentId: order!.paymentId, account: "sales", side: "debit", amountGrosz: 1 },
    ]);
  });
  assert.deepEqual(reasons(await reconcile(ports)), ["ledger_unbalanced"]);
  const postings = await store.readLedger(order!.paymentId);
  assert.equal(postings.length, 3);
  const debit = postings.find((posting) => posting.account === "provider_receivable" && posting.side === "debit");
  const credit = postings.find((posting) => posting.account === "sales" && posting.side === "credit");
  const stray = postings.find((posting) => posting.id === "bad");
  assert.equal(debit?.amountGrosz, totalGrosz);
  assert.equal(credit?.amountGrosz, totalGrosz);
  assert.equal(stray?.amountGrosz, 1);
});
