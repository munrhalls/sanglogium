import type { ShippingOption } from "@/features/shipping";
import { goodsOf } from "@/features/checkout/core/rules/goods";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";

export function validShippingCost(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// The delivery the buyer chose, or null when there is none or it was quoted for other goods.
export function savedQuote(
  session: Pick<CheckoutSession, "shippingCode" | "shippingCost" | "shippingFor">,
  basket: { productId: string; quantity: number }[]
): { method: string; grosz: number } | null {
  const { shippingCode, shippingCost, shippingFor } = session;
  if (!shippingCode?.trim() || !validShippingCost(shippingCost) || shippingFor !== goodsOf(basket)) return null;
  return { method: shippingCode, grosz: shippingCost };
}

export function usableRate(option: ShippingOption): boolean {
  const grosz = Math.round(option.amount * 100);
  return option.currency === "PLN" && Boolean(option.rateId.trim()) &&
    validShippingCost(grosz);
}

// Match the rate and price against the carrier's options. The price is in grosz:
// the carrier's zloty amount × 100, rounded.
export function findOffered(
  options: ShippingOption[],
  rateId: string | undefined,
  grosz: number | undefined
): ShippingOption | undefined {
  if (!rateId || !validShippingCost(grosz)) return undefined;
  return options.find((option) => usableRate(option) && option.rateId === rateId && Math.round(option.amount * 100) === grosz);
}
