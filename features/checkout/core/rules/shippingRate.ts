import type { ShippingOption } from "@/features/shipping";

export function validShippingCost(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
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
