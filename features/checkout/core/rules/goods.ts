// The goods a shipping quote was made for: productId:quantity joined by ",", sorted by productId.
export function goodsOf(basket: { productId: string; quantity: number }[]): string {
  return [...basket]
    .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0))
    .map((item) => `${item.productId}:${item.quantity}`)
    .join(",");
}
