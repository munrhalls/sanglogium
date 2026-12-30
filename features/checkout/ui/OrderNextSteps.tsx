import Link from 'next/link'

export default function OrderNextSteps({ testMode }: { testMode: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="card-base">
        <h3 className="type-overline mb-4">What happens next</h3>
        <p className="type-body">
          {testMode
            ? 'The demo is complete. This test order won’t be shipped.'
            : 'Your payment is received. Your order will be packed and sent to the address shown.'}
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <Link href="/" className="btn-primary block text-center py-3">Continue shopping</Link>
      </div>

      <div className="card-base">
        <h3 className="type-overline mb-2">Need help?</h3>
        <p className="type-section-caption mb-3">If you have any questions about your order, contact our support team.</p>
        <a
          href="mailto:support@sanglogium.com?subject=Order%20Support%20Request"
          className="btn-secondary inline-block px-4 py-2 text-sm"
        >
          Email support
        </a>
      </div>
    </div>
  )
}
