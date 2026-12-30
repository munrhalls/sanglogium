import { WarningCircle } from '@phosphor-icons/react/dist/ssr'
import { RefreshButton } from '@/features/checkout/ui/RefreshButton'

export default function PaymentUnexpectedStatus({ paymentIntentId }: { paymentIntentId: string }) {
  return (
    <div className="max-w-xl mx-auto">
      <section role="alert" className="card-base">
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <WarningCircle size={24} className="text-error-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <h1 className="type-section-sub">Payment status unavailable</h1>
          </div>
          <p className="type-body text-text-caption">
            Please don’t pay again. Check the status of this payment. If it’s still unclear, contact support with this reference.
          </p>
          <code className="block min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] select-all font-mono type-caption text-brand-400 bg-surface-elevated rounded-md px-3 py-2">
            {paymentIntentId}
          </code>
          <div className="flex flex-wrap gap-3 min-w-0 max-w-full">
            <RefreshButton />
            <a href="/contact" className="btn-secondary px-6 py-2.5">Contact support</a>
          </div>
        </div>
      </section>
    </div>
  )
}
