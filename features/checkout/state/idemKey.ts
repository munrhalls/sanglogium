import { finishCheckoutAction } from "@/features/checkout/actions/finishCheckoutAction";

const PREFIX = "checkout-idem:";

// The Pay request's key, kept in the tab under the page's request key:
// a reload or retry reuses it, any change to what is bought or where it goes makes a new one.
export function idemKeyFor(requestKey: string): string | null {
  const storageKey = PREFIX + requestKey;
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) return saved;
    const key = crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
    return sessionStorage.getItem(storageKey) === key ? key : null;
  } catch {
    // A one-off key that cannot survive a reload is unsafe for a payment retry.
    return null;
  }
}

// A different purchase can already have a retry key, even for the same basket.
export async function finishOpenCheckout(orderId: string): Promise<boolean> {
  const completed = await finishCheckoutAction(orderId);
  if (!completed) return false;
  if (completed.requestKey && completed.idemKey) {
    const key = PREFIX + completed.requestKey;
    if (sessionStorage.getItem(key) === completed.idemKey) sessionStorage.removeItem(key);
  }
  return completed.clearBasket;
}
