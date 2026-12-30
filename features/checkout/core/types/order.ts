export type ShipTo = { regionCode: string; postalCode: string; street: string; streetNumber: string; city: string }
export type OrderState = "awaiting_payment" | "paid" | "expired"
export type PaymentStatus =
  | "requires_payment_method" | "requires_confirmation" | "requires_action"
  | "processing" | "requires_capture" | "canceled" | "succeeded"
export type Payment = {
  id: string
  testMode: boolean
  status: PaymentStatus
  amount: number                                   // grosz
  currency: string                                 // "pln"
  clientSecret: string
  metadata: Record<string, string>
  shipping: { name: string; phone: string } | null // the address travels in metadata ship_to
  receiptEmail: string | null
  charge: { id: string; amount: number } | null    // the succeeded charge
  created: number                                  // epoch seconds
}
export type MoneyMove = { paymentId: string; kind: "refund" | "refund_failed" | "dispute"; amount: number; stripeId: string; at: number }   // at: epoch seconds
export type Line = { offerId: string; qty: number; title: string; unitGrosz: number }
export type OrderView = { id: string; state: OrderState; idemKey: string | null; stripePi: string | null; totalGrosz: number; holdUntil: number; lines: Line[] }
// A paid order as its owner sees it. refundedGrosz and disputedGrosz: money that went back so far.
// sent: its parcel, and whether its buyer was emailed the number; null while there is none.
// A paid order as its buyer sees it.
export type BuyerOrder = {
  id: string; paidAt: number; totalGrosz: number
  email: string; name: string; phone: string; shipTo: ShipTo; shipMethod: string; lines: Line[]
}
// The same order with what the owner works on: its payment, the money that went back and its parcel.
export type PaidOrder = BuyerOrder & {
  paymentId: string | null; refundedGrosz: number; disputedGrosz: number
  sent: { tracking: string; at: number; emailed: boolean } | null
}
export type ReserveRefusal = "key_reused" | "paid_already" | "too_many_units" | "total_changed" | "too_many_holds" | "unknown_offer" | "sold" | "held"
export type ReserveInput = {
  idemKey: string; requestHash: string; ipHash: string
  lines: Line[]
  email: string; name: string; phone: string; shipTo: ShipTo
  shipMethod: string; shipGrosz: number
  expectedTotal: number
  replaces: { orderId: string; pi: string | null } | null
  now: number
}
export type ReserveResult =
  | { ok: true; orderId: string; total: number; holdUntil: number }
  | { ok: false; reason: ReserveRefusal; total?: number; heldUntil?: number; ended?: string[] }
export type RebuildInput = {
  orderId: string; stripePi: string; chargeId: string; amount: number
  lines: Line[]
  email: string; name: string; phone: string; shipTo: ShipTo
  shipMethod: string; shipGrosz: number
  created: number; now: number                     // epoch ms
}
export type PayInput = {
  idemKey: string; botToken: string; ipHash: string
  lines: { offerId: string; qty: number }[]
  email: string; name: string; phone: string; shipTo: ShipTo
  ship: { method: string; grosz: number }
  expectedTotal: number
  sessionOrderId: string | null
}
export type PayResult =
  | { ok: true; orderId: string; total: number; clientSecret: string; holdUntil: number; paymentId: string }   // holdUntil and heldUntil: epoch ms; paymentId: the validated bank payment for this order
  | { ok: false; reason: "bot" | "no_price" | "processing" | "bank_unavailable" | ReserveRefusal; total?: number; heldUntil?: number; paymentId?: string }   // paymentId: with paid_already, the paid payment; with processing, the payment to check (only for the same session and order)
