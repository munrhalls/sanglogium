import type { OrderBook } from '@/features/admin/core/ports'

// Marks first, emails second: a failed email never hides a sent parcel, and a second click emails nobody.
// not_to_send: it was sent already, or its money went back. not_emailed: it is marked, but its buyer may not have the number.
export async function sendOrder(
  ports: OrderBook,
  orderId: string,
  tracking: string
): Promise<'sent' | 'not_emailed' | 'not_to_send'> {
  if (!(await ports.markSent(orderId, tracking))) return 'not_to_send'
  try {
    const [order] = await ports.ordersById([orderId])
    await ports.emailBuyer(order, tracking)
    await ports.markEmailed(orderId, tracking)
    return 'sent'
  } catch {
    return 'not_emailed'
  }
}
