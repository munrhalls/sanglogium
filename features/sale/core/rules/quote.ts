import type { LineRequest, Offer, Parcel, Quote, QuotedLine } from "@/features/sale/core/types/saleTypes";

export type QuoteError = "empty" | "quantity" | "unknown_product" | "stock" | "vat" | "price";

export function includedVatGrosz(grossGrosz: number, vatBps: number): number {
  const net = Math.floor((grossGrosz * 10000) / (10000 + vatBps));
  return grossGrosz - net;
}

export function quoteLines(
  offers: readonly Offer[],
  lines: readonly LineRequest[],
): { ok: true; quote: Quote } | { ok: false; error: QuoteError } {
  if (lines.length === 0) return { ok: false, error: "empty" };
  const byId = new Map(offers.map((offer) => [offer.productId, offer]));
  const quoted: QuotedLine[] = [];
  const parcels: Parcel[] = [];
  let goodsGrossGrosz = 0;
  let goodsVatGrosz = 0;
  let vatBps: number | null = null;

  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      return { ok: false, error: "quantity" };
    }
    const offer = byId.get(line.productId);
    if (!offer) return { ok: false, error: "unknown_product" };
    if (
      !Number.isInteger(offer.priceGrosz) ||
      offer.priceGrosz < 0 ||
      !Number.isInteger(offer.vatBps) ||
      offer.vatBps < 0 ||
      !Number.isInteger(offer.stock)
    ) {
      return { ok: false, error: "price" };
    }
    if (offer.stock < line.quantity) return { ok: false, error: "stock" };
    if (vatBps === null) vatBps = offer.vatBps;
    if (offer.vatBps !== vatBps) return { ok: false, error: "vat" };
    const lineGrossGrosz = offer.priceGrosz * line.quantity;
    const lineVatGrosz = includedVatGrosz(lineGrossGrosz, offer.vatBps);
    goodsGrossGrosz += lineGrossGrosz;
    goodsVatGrosz += lineVatGrosz;
    quoted.push({
      productId: offer.productId,
      title: offer.title,
      quantity: line.quantity,
      unitPriceGrosz: offer.priceGrosz,
      vatBps: offer.vatBps,
      lineGrossGrosz,
      lineVatGrosz,
    });
    for (let unit = 0; unit < line.quantity; unit += 1) {
      parcels.push({
        weightGrams: offer.weightGrams,
        lengthMm: offer.lengthMm,
        widthMm: offer.widthMm,
        heightMm: offer.heightMm,
      });
    }
  }

  return { ok: true, quote: { lines: quoted, goodsGrossGrosz, goodsVatGrosz, parcels } };
}

export function requestHash(input: {
  lines: readonly LineRequest[];
  email: string;
  address: unknown;
  serviceId: string;
  shownTotalGrosz: number;
}): string {
  const lines = [...input.lines]
    .map((line) => ({ productId: line.productId, quantity: line.quantity }))
    .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0));
  return JSON.stringify({
    lines,
    email: input.email,
    address: input.address,
    serviceId: input.serviceId,
    shownTotalGrosz: input.shownTotalGrosz,
  });
}
