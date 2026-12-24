import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";

// The checkout's unsold counts, written in one transaction.
export async function setStockCounts(counts: { id: string; stock: number }[]): Promise<void> {
  if (counts.length === 0) return;
  const transaction = backendClient.transaction();
  for (const { id, stock } of counts) {
    transaction.patch(id, { set: { stock, reservedStock: 0 } });
  }
  await transaction.commit();
}
