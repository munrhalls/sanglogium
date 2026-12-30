// At most 254 characters, no spaces, one "@" with text before it and a dot inside the domain.
// Stripe refuses anything looser as the receipt address, and the payment then fails at Pay.
export function isEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value);
}
