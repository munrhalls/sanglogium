export type PaidPayment = {
  id: string
  amount: number
  currency: string
  created: number
}

export type PaymentWithoutOrder = {
  paymentIntentId: string
  amount: number
  currency: string
  createdAt: string
  orderWaits: boolean // its order exists, but confirming it failed just now
}

// Why the panel stays shut. "stranger": anyone whose confirmed email is not on the owner list; they are told nothing.
export type DoorFault = 'stranger' | 'no_password' | 'google' | 'no_two_factor' | 'old_sign_in'

// What a change answers: the sentence the owner reads.
export type Answer = { ok: boolean; text: string }

// shelf: units the owner can count. reserved: those among them in an open checkout, or sold and still to send.
export type StockRow = { id: string; name: string; shelf: number; reserved: number }
