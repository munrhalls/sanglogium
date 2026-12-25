import type { ShippingOption } from "@/features/shipping";

// The carrier's option with this code at this price, if it is offered. The price is in grosz:
// the carrier's zloty amount × 100, rounded.
export function findOffered(
  options: ShippingOption[],
  rateId: string | undefined,
  grosz: number | undefined
): ShippingOption | undefined {
  if (!rateId || grosz === undefined || !Number.isSafeInteger(grosz) || grosz < 1) return undefined;
  return options.find((option) => option.rateId === rateId && Math.round(option.amount * 100) === grosz);
}
