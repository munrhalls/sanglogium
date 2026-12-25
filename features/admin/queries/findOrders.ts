import type { PaidOrder } from '@/features/checkout'
import type { OrderBook } from '@/features/admin/core/ports'
import { textHolds } from '@/features/admin/core/rules/textHolds'

// The newest 20 paid orders whose number, name or email holds every word of the query.
export async function findOrders(ports: OrderBook, query: string): Promise<PaidOrder[]> {
  if (!query.trim()) return []
  const found = (await ports.buyers()).filter((b) => textHolds(`${b.orderId} ${b.name} ${b.email}`, query))
  return ports.ordersById(found.slice(0, 20).map((b) => b.orderId))
}
