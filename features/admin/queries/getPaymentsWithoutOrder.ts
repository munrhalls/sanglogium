import type { AdminLedgers } from '@/features/admin/core/ports'
import type { PaymentWithoutOrder } from '@/features/admin/core/types/adminTypes'

// Paid Stripe payments of the last 30 days that are not matched to an order, newest first.
// Hidden: a payment with an order in Sanity (legacy), and a payment whose checkout order is paid
// and matches it: currency pln and amount equal to the order's totalGrosz.
// Shown with its state: a checkout order awaiting payment or expired, no order at all ('missing'),
// or a paid checkout order whose payment differs in amount or currency ('mismatch', with expectedGrosz).
export async function getPaymentsWithoutOrder(
  ports: AdminLedgers,
  now: number
): Promise<PaymentWithoutOrder[]> {
  const createdSince = Math.floor(now / 1000) - 30 * 24 * 60 * 60
  const payments = await ports.listSucceededPayments(createdSince)
  if (payments.length === 0) return []
  const orderedIds = new Set(await ports.findOrderedPaymentIds(payments.map((p) => p.id)))
  const notInSanity = payments.filter((p) => !orderedIds.has(p.id))
  const stored = await ports.ordersForPayments(notInSanity.map((p) => p.id))
  return notInSanity
    .flatMap<{ p: (typeof payments)[number]; orderState: PaymentWithoutOrder['orderState']; expectedGrosz?: number }>((p) => {
      const order = stored.get(p.id)
      if (order?.state === 'paid') {
        if (p.currency === 'pln' && p.amount === order.totalGrosz) return []
        return [{ p, orderState: 'mismatch', expectedGrosz: order.totalGrosz }]
      }
      return [{ p, orderState: order?.state ?? 'missing' }]
    })
    .sort((a, b) => b.p.created - a.p.created)
    .map(({ p, orderState, expectedGrosz }) => ({
      paymentIntentId: p.id,
      amount: p.amount,
      currency: p.currency,
      createdAt: new Date(p.created * 1000).toISOString(),
      orderState,
      ...(expectedGrosz === undefined ? {} : { expectedGrosz }),
      liveMode: p.liveMode,
    }))
}
