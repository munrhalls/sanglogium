import { redirect } from 'next/navigation'
import { getReceipt, PaymentConfirmedView } from '@/features/checkout/server'
import { PaymentVerificationFailed, PaymentDeclined, PaymentCanceled, PaymentProcessing, PaymentUnexpectedStatus } from '@/features/checkout'

export const metadata = { title: "Your Payment — Sang Logium" };

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ payment_intent?: string }>
}) {
  const { payment_intent: paymentIntentId } = await searchParams
  // Opened without a payment: there is no receipt to show.
  if (!paymentIntentId) redirect('/basket')

  const result = await getReceipt(paymentIntentId)

  switch (result.kind) {
    case 'succeeded':
      return <PaymentConfirmedView receipt={result.receipt} />
    case 'verificationFailed':
      return <PaymentVerificationFailed paymentIntentId={paymentIntentId} />
    case 'declined':
      return <PaymentDeclined message="Payment was declined." />
    case 'canceled':
      return <PaymentCanceled />
    case 'processing':
      return <PaymentProcessing paymentIntentId={paymentIntentId} />
    default:
      return <PaymentUnexpectedStatus paymentIntentId={paymentIntentId} />
  }
}
