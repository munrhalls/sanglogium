import type { Store } from "@/features/checkout/core/ports";
import type { StockCounts } from "@/features/checkout/core/types/checkoutTypes";

// The storefront's counts follow every change to unsold stock. A failed write only delays
// the count (the daily sweep rewrites it), so it never fails the store call.
export function withStockCounts(ports: { stockCounts: StockCounts }, store: Store): Store {
  async function write(touched: () => Promise<string[]>): Promise<void> {
    try {
      const ids = new Set(await touched());
      const counts = (await store.stock())
        .filter((offer) => ids.has(offer.offerId))
        .map((offer) => ({ id: offer.offerId, stock: offer.unsold }));
      await ports.stockCounts.set(counts);
    } catch (error) {
      console.error("stock count write", error);
    }
  }

  return {
    ...store,
    async markPaid(orderId, chargeId, amount, at) {
      const answer = await store.markPaid(orderId, chargeId, amount, at);
      if (answer === "paid") {
        await write(async () => (await store.orderView(orderId))?.lines.map((l) => l.offerId) ?? []);
      }
      return answer;
    },
    async rebuildPaid(r) {
      const rebuilt = await store.rebuildPaid(r);
      await write(async () => r.lines.map((l) => l.offerId));
      return rebuilt;
    },
    async addUnits(offerId, n) {
      const free = await store.addUnits(offerId, n);
      await write(async () => [offerId]);
      return free;
    },
    async setShelf(offerId, seen, count) {
      const answer = await store.setShelf(offerId, seen, count);
      if (answer === "set") await write(async () => [offerId]);
      return answer;
    },
  };
}
