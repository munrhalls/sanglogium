import type { StockBook } from '@/features/admin/core/ports'
import type { StockRow } from '@/features/admin/core/types/adminTypes'

// Every published product with its units, the fewest for sale first. One the checkout never stocked has none.
export async function getStock(ports: StockBook): Promise<StockRow[]> {
  const [products, offers] = await Promise.all([ports.products(), ports.shelf()])
  const units = new Map(offers.map((offer) => [offer.offerId, offer]))
  return products
    .map((product) => {
      const { free, reserved } = units.get(product.id) ?? { free: 0, reserved: 0 }
      return { id: product.id, name: product.name ?? product.id, shelf: free + reserved, reserved }
    })
    .sort((a, b) => a.shelf - a.reserved - (b.shelf - b.reserved) || a.name.localeCompare(b.name))
}
