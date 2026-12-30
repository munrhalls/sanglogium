export type PaidPayment = {
  id: string
  amount: number
  currency: string
  created: number
  liveMode: boolean
}

export type PaymentWithoutOrder = {
  paymentIntentId: string
  amount: number
  currency: string
  createdAt: string
  orderState: 'awaiting_payment' | 'expired' | 'missing' | 'mismatch'
  expectedGrosz?: number // set for 'mismatch': the order total in PLN grosz
  liveMode: boolean
}

// Why the panel stays shut. "stranger": anyone whose confirmed email is not on the owner list; they are told nothing.
export type DoorFault = 'stranger' | 'no_password' | 'google' | 'no_two_factor' | 'old_sign_in'

// What a change answers: the sentence the owner reads.
export type Answer = { ok: boolean; text: string }

// shelf: units the owner can count. reserved: those among them in an open checkout, or sold and still to send.
export type StockRow = { id: string; name: string; shelf: number; reserved: number }
