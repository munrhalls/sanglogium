const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The browser's whole say in a Pay. Null when anything is missing or malformed.
export function readPayRequest(
  body: unknown
): { requestKey: string; idemKey: string; botToken: string; expectedTotal: number } | null {
  if (typeof body !== "object" || body === null) return null;
  const { requestKey, idemKey, botToken, expectedTotal } = body as Record<string, unknown>;
  if (typeof requestKey !== "string" || !/^[0-9a-f]{64}$/.test(requestKey)) return null;
  if (typeof idemKey !== "string" || !UUID.test(idemKey)) return null;
  if (typeof botToken !== "string" || botToken.length === 0 || botToken.length > 2048) return null;
  if (typeof expectedTotal !== "number" || !Number.isSafeInteger(expectedTotal) || expectedTotal <= 0) return null;
  return { requestKey, idemKey, botToken, expectedTotal };
}
