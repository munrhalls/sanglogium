const PAYMENTS = "https://dashboard.stripe.com/";
const TEST_SHOP = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_") ?? false;

// Test payments live under /test/ in Stripe's dashboard. live: said by the payment itself; without it, the shop's own mode decides.
export function StripePaymentLink({ paymentId, live = !TEST_SHOP }: { paymentId: string; live?: boolean }) {
  return (
    <a href={`${PAYMENTS}${live ? "" : "test/"}payments/${paymentId}`} target="_blank" rel="noreferrer" className="text-sm text-text-body underline">
      Open in Stripe ↗
    </a>
  );
}
