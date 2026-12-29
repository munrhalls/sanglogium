import type { ShippingOption } from "@/features/shipping";

export function usableRate(option: ShippingOption): boolean {
  const grosz = Math.round(option.amount * 100);
  return option.currency === "PLN" && Boolean(option.rateId.trim()) &&
    Number.isSafeInteger(grosz) && grosz > 0;
}

// Match the rate and price against the carrier's options. The price is in grosz:
// the carrier's zloty amount × 100, rounded.
export function offeredRate(
  options: ShippingOption[],
  rateId: string | undefined,
  grosz: number | undefined
): ShippingOption | undefined {
  if (!rateId || grosz === undefined || !Number.isSafeInteger(grosz) || grosz < 1) return undefined;
  return options.find((option) => usableRate(option) && option.rateId === rateId && Math.round(option.amount * 100) === grosz);
}
