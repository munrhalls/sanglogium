import type { Receipt } from '@/features/checkout/core/types/checkoutTypes'
import { formatPrice } from '@/platform/utils/price'

export default function ConfirmedOrderDetailsView({ receipt }: { receipt: Receipt }) {
  const { shipTo } = receipt

  return (
    <div className="card-base">
      <h2 className="type-section-sub border-b border-border-primary pb-4 mb-4">Order Details</h2>

      <div className="space-y-1 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-overline">Order reference</span>
          <span className="type-caption font-mono text-brand-400 whitespace-normal [overflow-wrap:anywhere] select-all">{receipt.orderId}</span>
        </div>
        <p className="type-section-caption">{receipt.testMode ? 'Stripe test receipt' : 'Payment received'}</p>
        <p className="type-section-caption">
          Email: <span className="text-brand-400">{receipt.email}</span>
        </p>
      </div>

      <div className="mt-4">
        <h3 className="type-overline border-b border-border-secondary pb-2 mb-3">Items</h3>
        <ul className="space-y-3">
          {receipt.lines.map((line) => (
            <li key={line.offerId} className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="type-card-title line-clamp-2">{line.title}</p>
                <p className="type-section-caption">
                  × {line.qty}
                  <span className="ml-1">({formatPrice(line.unitGrosz)} each)</span>
                </p>
              </div>
              <span className="type-price flex-shrink-0">{formatPrice(line.unitGrosz * line.qty)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-1.5 border-t border-border-secondary pt-4 mt-4">
        <div className="flex justify-between items-baseline">
          <span className="type-section-caption">Shipping</span>
          <span className="type-price">{formatPrice(receipt.shipGrosz)}</span>
        </div>
        <div className="flex justify-between items-baseline border-t border-border-primary pt-3 mt-2">
          <span className="type-section-sub">Total</span>
          <span className="type-section-sub tabular-nums text-brand-400">{formatPrice(receipt.totalGrosz)}</span>
        </div>
      </div>

      <div className="mt-4 rounded-md bg-surface-subtle border border-border-secondary p-4">
        <h3 className="type-overline mb-2">Shipping address</h3>
        <address className="not-italic space-y-0.5">
          <p className="type-body">{receipt.name}</p>
          <p className="type-body">{shipTo.street} {shipTo.streetNumber}</p>
          <p className="type-body">{shipTo.postalCode} {shipTo.city}</p>
          <p className="type-section-caption">{shipTo.regionCode}</p>
          <p className="type-section-caption">{receipt.phone}</p>
        </address>
      </div>
    </div>
  )
}
