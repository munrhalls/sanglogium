import type { PaidPayment } from './types/adminTypes'

export type AdminLedgers = {
  listSucceededPayments: (createdSince: number) => Promise<PaidPayment[]>
  findOrderedPaymentIds: (paymentIntentIds: string[]) => Promise<string[]>
  ordersForPayments: (paymentIntentIds: string[]) => Promise<Map<string, { state: 'paid' | 'awaiting_payment' | 'expired'; totalGrosz: number }>> // the checkout's store; totalGrosz is the order total in PLN grosz
}
