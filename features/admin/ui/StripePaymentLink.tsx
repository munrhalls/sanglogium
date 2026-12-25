// Test payments live under /test/ in Stripe's dashboard.
const PAYMENTS = `https://dashboard.stripe.com/${process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_") ? "test/" : ""}payments/`;

export function StripePaymentLink({ paymentId }: { paymentId: string }) {
  return (
    <a href={PAYMENTS + paymentId} target="_blank" rel="noreferrer" className="text-sm text-text-body underline">
      Open in Stripe ↗
    </a>
  );
}
