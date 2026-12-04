import type { SalePorts } from "@/features/sale/core/ports";
import { quoteLines } from "@/features/sale/core/rules/quote";
import type { LineRequest, Quote, ShippingOption } from "@/features/sale/core/types/saleTypes";

export function linesFrom(input: unknown): LineRequest[] | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Record<string, unknown>;
  if (!Array.isArray(body.lines)) return null;
  const lines: LineRequest[] = [];
  for (const line of body.lines) {
    if (!line || typeof line !== "object") return null;
    const row = line as Record<string, unknown>;
    if (typeof row.productId !== "string" || !Number.isInteger(row.quantity)) return null;
    lines.push({ productId: row.productId, quantity: row.quantity as number });
  }
  return lines;
}

export type QuoteCartResult = { ok: true; quote: Quote } | { ok: false; error: "lines" | "empty" | "quantity" | "unknown_product" | "stock" | "vat" | "price" };

export async function quoteCart(ports: Pick<SalePorts, "store">, input: unknown): Promise<QuoteCartResult> {
  const lines = linesFrom(input);
  if (!lines) return { ok: false, error: "lines" };
  const offers = await ports.store.readOffers(lines.map((line) => line.productId));
  const quoted = quoteLines(offers, lines);
  if (!quoted.ok) return quoted;
  return { ok: true, quote: quoted.quote };
}

export type ShippingOptionsResult =
  | { ok: true; options: ShippingOption[]; goodsGrossGrosz: number }
  | { ok: false; error: "lines" | "empty" | "quantity" | "unknown_product" | "stock" | "vat" | "price" | "address" | "shipping" };

export async function shippingOptions(
  ports: Pick<SalePorts, "store" | "matchAddress" | "quoteShipping">,
  input: unknown,
): Promise<ShippingOptionsResult> {
  const lines = linesFrom(input);
  if (!lines) return { ok: false, error: "lines" };
  const address = await ports.matchAddress((input as { address?: unknown }).address);
  if (!address) return { ok: false, error: "address" };
  const offers = await ports.store.readOffers(lines.map((line) => line.productId));
  const quoted = quoteLines(offers, lines);
  if (!quoted.ok) return quoted;
  const options = await ports.quoteShipping(quoted.quote.parcels, address);
  if (options.length === 0) return { ok: false, error: "shipping" };
  return { ok: true, options, goodsGrossGrosz: quoted.quote.goodsGrossGrosz };
}
