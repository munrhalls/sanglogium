import type { Store } from "@/features/checkout/core/ports";
import type { StockCounts } from "@/features/checkout/core/types/checkoutTypes";

export async function publishStockCounts(
  stockCounts: StockCounts,
  store: Store,
  touched: () => Promise<string[]>
): Promise<void> {
  // Retry only the storefront update. A competing write invalidates the revision,
  // so each attempt must read the revision before reading unsold units.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ids = new Set(await touched());
      if (!ids.size) return;
      const revisions = await stockCounts.revisions?.([...ids]);
      const counts = (await store.stock())
        .filter((offer) => ids.has(offer.offerId))
        .map((offer) => ({ id: offer.offerId, stock: offer.unsold }));
      await stockCounts.set(counts, revisions);
      return;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
}
