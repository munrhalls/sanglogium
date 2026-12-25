import type { AdminLedgers } from '@/features/admin/core/ports'
import type { PaymentWithoutOrder } from '@/features/admin/core/types/adminTypes'

// Paid Stripe payments of the last 30 days that have no order, neither an old one in Sanity
// nor a paid one in the checkout's store, newest first.
// When Stripe's message about a payment got lost, its order still waits. It is confirmed here, so it joins the paid orders.
export async function getPaymentsWithoutOrder(
  ports: AdminLedgers,
  now: number
): Promise<PaymentWithoutOrder[]> {
  const createdSince = Math.floor(now / 1000) - 30 * 24 * 60 * 60
  const payments = await ports.listSucceededPayments(createdSince)
  if (payments.length === 0) return []
  const ids = payments.map((p) => p.id)
  const states = await ports.orderStates(ids)
  const ordered = new Set(ids.filter((id) => states[id] === 'paid'))
  // One after another: the live site's database client hangs when more than 20 calls run at once.
  for (const id of ids.filter((id) => states[id] === 'awaiting_payment')) {
    try {
      await ports.confirmPayment(id)
      ordered.add(id)
    } catch {
      // Not confirmed, so the payment stays in the list, marked as one whose order waits.
    }
  }
  const open = payments.filter((p) => !ordered.has(p.id))
  if (open.length === 0) return []
  const old = await ports.findOrderedPaymentIds(open.map((p) => p.id))
  return open
    .filter((p) => !old.includes(p.id))
    .sort((a, b) => b.created - a.created)
    .map((p) => ({
      paymentIntentId: p.id,
      amount: p.amount,
      currency: p.currency,
      createdAt: new Date(p.created * 1000).toISOString(),
      orderWaits: states[p.id] === 'awaiting_payment',
    }))
}
