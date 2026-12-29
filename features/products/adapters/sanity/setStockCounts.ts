import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";

// Read before the database count so a later storefront update wins the race.
export async function readStockRevisions(ids: string[]): Promise<Map<string, string>> {
  const rows = await backendClient.fetch<{ _id: string; _rev: string }[]>(
    "*[_id in $ids]{_id, _rev}", { ids }, { cache: "no-store" }
  );
  return new Map(rows.map(({ _id, _rev }) => [_id, _rev]));
}

// The checkout's unsold counts, written in one transaction.
export async function setStockCounts(counts: { id: string; stock: number }[], revisions?: Map<string, string>): Promise<void> {
  if (counts.length === 0) return;
  const transaction = backendClient.transaction();
  for (const { id, stock } of counts) {
    const revision = revisions?.get(id);
    if (revisions && !revision) throw new Error("Missing storefront product revision");
    transaction.patch(id, (patch) => {
      if (revision) patch.ifRevisionId(revision);
      return patch.set({ stock, reservedStock: 0 });
    });
  }
  await transaction.commit();
}
