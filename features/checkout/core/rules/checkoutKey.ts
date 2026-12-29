import { combinedItems } from "@/features/checkout/core/rules/goods";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";

// Bind the page the buyer reviewed to the current signed session, even across tabs.
export async function checkoutKey(session: CheckoutSession, grandTotal: number): Promise<string> {
  const { address, email } = session;
  // Covers everything the Pay request's hash covers, so any change gets a new idemKey.
  const keyed = JSON.stringify({
    basket: combinedItems(session.basket)
      .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0)),
    address,
    email,
    shippingCode: session.shippingCode,
    shippingCost: session.shippingCost,
    grandTotal,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyed));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
