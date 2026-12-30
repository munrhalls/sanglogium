import type { PaidOrder } from '@/features/checkout'
import type { PaidPayment } from './types/adminTypes'

export type AdminLedgers = {
  listSucceededPayments: (createdSince: number) => Promise<PaidPayment[]>
  findOrderedPaymentIds: (paymentIntentIds: string[]) => Promise<string[]> // old orders, in Sanity
  ordersForPayments: (paymentIntentIds: string[]) => Promise<Map<string, { state: 'paid' | 'awaiting_payment' | 'expired'; totalGrosz: number }>> // the checkout's store; totalGrosz is the order total in PLN grosz
  confirmPayment: (paymentIntentId: string) => Promise<unknown> // reads the payment at Stripe and marks its order paid
}

export type OrderBook = {
  buyers: () => Promise<{ orderId: string; name: string; email: string }[]> // of every paid order, newest first
  ordersById: (orderIds: string[]) => Promise<PaidOrder[]>
  markSent: (orderId: string, tracking: string) => Promise<boolean>
  markEmailed: (orderId: string, tracking: string) => Promise<void>
  emailBuyer: (order: PaidOrder, tracking: string) => Promise<void> // throws when the email service did not take the email
}

export type StockBook = {
  products: () => Promise<{ id: string; name: string | null }[]>
  shelf: () => Promise<{ offerId: string; free: number; reserved: number }[]>
}
