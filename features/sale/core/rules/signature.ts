import { createHmac, timingSafeEqual } from "node:crypto";

export function signPayload(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function signatureMatches(secret: string, payload: string, signature: string): boolean {
  const expected = signPayload(secret, payload);
  const given = Buffer.from(signature);
  const actual = Buffer.from(expected);
  if (given.length !== actual.length) return false;
  return timingSafeEqual(given, actual);
}
