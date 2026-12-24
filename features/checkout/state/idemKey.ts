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

// After a paid order, so the same basket can be bought again.
export function forgetIdemKeys(): void {
  for (const storageKey of Object.keys(sessionStorage)) {
    if (storageKey.startsWith(PREFIX)) sessionStorage.removeItem(storageKey);
  }
}
