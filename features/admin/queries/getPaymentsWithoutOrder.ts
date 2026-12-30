import type { AdminLedgers } from '@/features/admin/core/ports'
import type { PaymentWithoutOrder } from '@/features/admin/core/types/adminTypes'

// Paid Stripe payments of the last 30 days that are not matched to an order, newest first.
// When Stripe's message about a payment got lost, its order still waits. It is confirmed here, so it joins the paid orders.
// Hidden: a payment with an order in Sanity (legacy), and a payment whose checkout order is paid
// and matches it: currency pln and amount equal to the order's totalGrosz.
// Shown with its state: a checkout order still awaiting payment (confirming it failed just now) or expired,
// no order at all ('missing'), or a paid checkout order whose payment differs in amount or currency
// ('mismatch', with expectedGrosz).
export async function getPaymentsWithoutOrder(
  ports: AdminLedgers,
  now: number
): Promise<PaymentWithoutOrder[]> {
  const createdSince = Math.floor(now / 1000) - 30 * 24 * 60 * 60
  const payments = await ports.listSucceededPayments(createdSince)
  if (payments.length === 0) return []
  const orders = await ports.ordersForPayments(payments.map((p) => p.id))
  const waiting = payments.map((p) => p.id).filter((id) => orders.get(id)?.state === 'awaiting_payment')
  // One after another: the live site's database client hangs when more than 20 calls run at once.
  for (const id of waiting) {
    try {
      await ports.confirmPayment(id)
    } catch {
      // Not confirmed, so the payment stays in the list, marked as one whose order waits.
    }
  }
  if (waiting.length > 0) {
    for (const [id, order] of await ports.ordersForPayments(waiting)) orders.set(id, order)
  }
  const open = payments.flatMap<{ p: (typeof payments)[number]; orderState: PaymentWithoutOrder['orderState']; expectedGrosz?: number }>((p) => {
    const order = orders.get(p.id)
    if (order?.state === 'paid') {
      if (p.currency === 'pln' && p.amount === order.totalGrosz) return []
      return [{ p, orderState: 'mismatch', expectedGrosz: order.totalGrosz }]
    }
    return [{ p, orderState: order?.state ?? 'missing' }]
  })
  if (open.length === 0) return []
  const legacy = new Set(await ports.findOrderedPaymentIds(open.map(({ p }) => p.id)))
  return open
    .filter(({ p }) => !legacy.has(p.id))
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
