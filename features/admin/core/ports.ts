import type { PaidPayment } from './types/adminTypes'

export type AdminLedgers = {
  listSucceededPayments: (createdSince: number) => Promise<PaidPayment[]>
  findOrderedPaymentIds: (paymentIntentIds: string[]) => Promise<string[]>
  orderForPayment: (paymentIntentId: string) => Promise<{ state: 'paid' | 'awaiting_payment' | 'expired' } | null> // the checkout's store
}
