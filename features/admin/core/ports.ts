import type { PaidPayment } from './types/adminTypes'

export type AdminLedgers = {
  listSucceededPayments: (createdSince: number) => Promise<PaidPayment[]>
  findOrderedPaymentIds: (paymentIntentIds: string[]) => Promise<string[]>
  orderForPayment: (paymentIntentId: string) => Promise<object | null> // the checkout's store
}
