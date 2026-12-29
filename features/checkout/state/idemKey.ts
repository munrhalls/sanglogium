import { finishCheckoutAction } from "@/features/checkout/actions/finishCheckoutAction";

const PREFIX = "checkout-idem:";

// The Pay request's key, kept in the tab under the page's request key:
// a reload or retry reuses it, any change to what is bought or where it goes makes a new one.
export function idemKeyFor(requestKey: string): string {
  const storageKey = `${PREFIX}${requestKey}`;
  let key = sessionStorage.getItem(storageKey);
  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
  }
  return key;
}

// An old receipt must not reset a newer purchase's retry key. Keep keys
// created or replaced while the server was confirming this receipt, too.
export async function finishOpenCheckout(orderId: string): Promise<boolean> {
  const keys = Object.keys(sessionStorage)
    .filter((name) => name.startsWith(PREFIX))
    .map((name) => [name, sessionStorage.getItem(name)] as const);

  if (!(await finishCheckoutAction(orderId))) return false;
  for (const [name, value] of keys) {
    if (sessionStorage.getItem(name) === value) sessionStorage.removeItem(name);
  }
  return true;
}
