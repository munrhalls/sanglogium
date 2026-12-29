import type { Store } from "@/features/checkout/core/ports";
import type { StockCounts } from "@/features/checkout/core/types/checkoutTypes";

// The storefront's counts follow every change to unsold stock. A failed write only delays
// the count (the daily sweep rewrites it), so it never fails the store call.
export function withStockCounts(ports: { stockCounts: StockCounts }, store: Store): Store {
  async function write(touched: () => Promise<string[]>): Promise<void> {
    // Retry only the storefront update. A competing write invalidates the revision,
    // so each attempt must read the revision before reading unsold units.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ids = new Set(await touched());
        if (!ids.size) return;
        const revisions = await ports.stockCounts.revisions?.([...ids]);
        const counts = (await store.stock())
          .filter((offer) => ids.has(offer.offerId))
          .map((offer) => ({ id: offer.offerId, stock: offer.unsold }));
        await ports.stockCounts.set(counts, revisions);
        return;
      } catch (error) {
        if (attempt === 1) console.error("stock count write", error);
      }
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
  };
}
