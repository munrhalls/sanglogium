import type { PaidPayment } from './types/adminTypes'

export type AdminLedgers = {
  listSucceededPayments: (createdSince: number) => Promise<PaidPayment[]>
  findOrderedPaymentIds: (paymentIntentIds: string[]) => Promise<string[]>
  orderForPayment: (paymentIntentId: string) => Promise<{ state: 'paid' | 'awaiting_payment' | 'expired'; totalGrosz: number } | null> // the checkout's store; totalGrosz is the order total in PLN grosz
}
