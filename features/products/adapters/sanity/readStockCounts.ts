import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";
import groq from "groq";

type StockRow = { id: string; stock: number | null; reservedStock: number | null };

export async function readStockCounts(): Promise<StockRow[]> {
  return backendClient.fetch<StockRow[]>(
    groq`*[_type == "product" && !(_id in path("drafts.**"))]{ "id": _id, stock, reservedStock }`
  );
}
