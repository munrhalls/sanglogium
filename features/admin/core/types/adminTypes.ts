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
  orderState: 'awaiting_payment' | 'expired' | 'missing'
  liveMode: boolean
}
