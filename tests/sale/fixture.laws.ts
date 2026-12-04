import assert from "node:assert/strict";
import { createMemoryStore, type MemoryStore } from "@/features/sale/adapters/memory/store";
import type { AuthorizeResult, Finding, SalePorts } from "@/features/sale/core/ports";
import type { Address, LedgerPosting, Offer, PlaceResult } from "@/features/sale/core/types/saleTypes";

export const address: Address = {
  name: "Ada",
  email: "ada@example.com",
  line1: "Dluga 1",
  postalCode: "00-001",
  city: "Warszawa",
};

export const goodsGrosz = 12300;
export const shippingGrosz = 1700;
export const totalGrosz = goodsGrosz + shippingGrosz;
export const vatGrosz = 2300;

export function offer(stock: number, title = "HD 600"): Offer {
  return {
    productId: "p1",
    title,
    priceGrosz: goodsGrosz,
    vatBps: 2300,
    stock,
    weightGrams: 500,
    lengthMm: 200,
    widthMm: 150,
    heightMm: 80,
  };
}

export function portsFor(
  store: MemoryStore,
  authorize: () => Promise<AuthorizeResult>,
  extras?: Partial<SalePorts>,
): SalePorts {
  let n = 0;
  const base: SalePorts = {
    store,
    async matchAddress() {
      return address;
    },
    async quoteShipping() {
      return [{ serviceId: "courier", label: "Courier", priceGrosz: shippingGrosz }];
    },
    authorize,
    async capture() {
      return { status: "captured", providerRef: "cap_1" };
    },
    async voidHold() {
      return "voided";
    },
    async sendResult() {},
    nextId() {
      n += 1;
      return `id-${n}`;
    },
    webhookSecret: "secret",
    async readProvider() {
      throw new Error("readProvider was not set for this proof");
    },
  };
  return { ...base, ...extras };
}

export function body(key: string, shown = totalGrosz, productId = "p1") {
  return {
    idempotencyKey: key,
    lines: [{ productId, quantity: 1 }],
    email: "ada@example.com",
    address: { line1: "Dluga 1" },
    serviceId: "courier",
    shownTotalGrosz: shown,
  };
}

export function orderOf(result: PlaceResult): { orderId: string; status: "confirmed" | "declined" | "confirming"; totalGrosz: number } {
  if (!result.ok) throw new Error(`expected an order, got ${result.error}`);
  return result;
}

export function assertCapture(postings: readonly LedgerPosting[], amountGrosz: number) {
  const debits = postings.filter((posting) => posting.side === "debit" && posting.account === "provider_receivable");
  const credits = postings.filter((posting) => posting.side === "credit" && posting.account === "sales");
  assert.equal(postings.length, 2);
  assert.equal(debits.length, 1);
  assert.equal(credits.length, 1);
  assert.equal(debits[0]?.amountGrosz, amountGrosz);
  assert.equal(credits[0]?.amountGrosz, amountGrosz);
}

export function reasons(findings: readonly Finding[]): Finding["reason"][] {
  return findings.map((finding) => finding.reason);
}
