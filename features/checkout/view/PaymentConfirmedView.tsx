import { CheckCircle, Lock } from '@phosphor-icons/react/dist/ssr'
import type { Receipt } from '@/features/checkout/core/types/checkoutTypes'
import ConfirmedOrderDetailsView from './ConfirmedOrderDetailsView'
import OrderNextSteps from '@/features/checkout/ui/OrderNextSteps'
import { CountOnce } from '@/features/analytics'
import { FinishCheckout } from '@/features/checkout/ui/FinishCheckout'
import { formatPrice } from '@/platform/utils/price'

interface Props {
  receipt: Receipt
}

export default function PaymentConfirmedView({ receipt }: Props) {
  return (
    <section aria-label="Order confirmation" className="flex flex-col gap-6">
      <CountOnce report={{ did: 'paid', orderId: receipt.orderId }} />
      <FinishCheckout orderId={receipt.orderId} lines={receipt.lines} />
      <div className="card-base">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle size={28} className="text-success-500 flex-shrink-0" aria-hidden="true" />
            <h1 className="type-section-hed">{receipt.testMode ? 'Test payment confirmed' : 'Payment confirmed'}</h1>
          </div>
          <p className="type-section-sub tabular-nums">{formatPrice(receipt.totalGrosz)}</p>
          <p className="type-section-caption">
            {receipt.testMode ? 'Stripe simulated this payment. No money was charged.' : 'We have received your payment.'}
          </p>
          <div className="flex items-center gap-1.5">
            <Lock size={12} className="text-text-caption flex-shrink-0" aria-hidden="true" />
            <span className="type-section-caption">Secured by Stripe</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg-touch:grid-cols-[3fr_2fr] lg-desktop:grid-cols-[3fr_2fr]">
        <div>
          <ConfirmedOrderDetailsView receipt={receipt} />
        </div>
        <OrderNextSteps testMode={receipt.testMode} />
      </div>
    </section>
  )
}
