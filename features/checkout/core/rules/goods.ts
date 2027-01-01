import { MAX_UNITS_PER_ORDER } from "@/features/checkout/core/definitions/orderLimits";

export function basketFault(items: { productId: string; quantity: number }[]) {
  if (!Array.isArray(items)) return "invalid_basket";
  let units = 0;
  for (const item of items) {
    if (typeof item?.productId !== "string" || !item.productId.trim() || /[:,]/.test(item.productId) ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1) return "invalid_basket";
    units += item.quantity;
    if (units > MAX_UNITS_PER_ORDER) return "excessive_quantity";
  }
  return null;
}

export function combinedItems(basket: { productId: string; quantity: number }[]) {
  const quantities = new Map<string, number>();
  for (const { productId, quantity } of basket) {
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }
  return Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
}

// The goods a shipping quote was made for: productId:quantity joined by ",", sorted by productId.
export function goodsOf(basket: { productId: string; quantity: number }[]): string {
  return combinedItems(basket)
    .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0))
    .map((item) => `${item.productId}:${item.quantity}`)
    .join(",");
}
