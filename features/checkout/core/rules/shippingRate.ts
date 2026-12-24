import type { ShippingOption } from "@/features/shipping";

// Whether this rate at this price is among the carrier's options. The price is in grosz:
// the carrier's zloty amount × 100, rounded.
export function isOffered(
  options: Pick<ShippingOption, "rateId" | "amount">[],
  rateId: string | undefined,
  grosz: number | undefined
): boolean {
  if (!rateId || grosz === undefined || !Number.isSafeInteger(grosz) || grosz < 1) return false;
  return options.some((option) => option.rateId === rateId && Math.round(option.amount * 100) === grosz);
}
