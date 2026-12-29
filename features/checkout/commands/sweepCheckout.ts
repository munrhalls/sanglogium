import { publishStockCounts } from "@/features/checkout/commands/publishStockCounts";
import type { Ports } from "@/features/checkout/core/ports";
import type { StockCounts } from "@/features/checkout/core/types/checkoutTypes";
import { runHousekeeping } from "@/features/checkout/commands/runHousekeeping";

// Housekeeping, then every storefront count that differs from the store's is rewritten.
export async function sweepCheckout(
  ports: Ports & { cronSecret: string; stockCounts: StockCounts },
  authorization: string | null
): Promise<{ status: 200 | 401 | 500; findings: string[] }> {
  const { status, findings } = await runHousekeeping(ports, authorization);
  if (status === 401) return { status, findings };

  try {
    const unsold = new Map(
      (await ports.store.stock()).map((offer): [string, number] => [offer.offerId, offer.unsold])
    );
    const wrong = (await ports.stockCounts.read()).flatMap((product) => {
      const stock = unsold.get(product.id);
      if (stock === undefined || (product.stock === stock && product.reservedStock === 0)) return [];
      return [product.id];
    });
    // Only the IDs survive the scan. A sale may already have changed the count.
    await publishStockCounts(ports.stockCounts, ports.store, async () => wrong);
  } catch (error) {
    console.error("stock count sweep", error);
    return { status: 500, findings: [...findings, "storefront stock reconciliation failed"] };
  }

  console.log("checkout sweep findings", findings);
  return { status, findings };
}
