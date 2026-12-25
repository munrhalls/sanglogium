import type { PaymentWithoutOrder } from "@/features/admin/core/types/adminTypes";
import { shopTime } from "@/features/admin/core/rules/shopText";
import { StripePaymentLink } from "./StripePaymentLink";

// Payments of the last 30 days that have no order. Null: they could not be checked.
export function PaymentsWithoutOrder({ payments }: { payments: PaymentWithoutOrder[] | null }) {
  if (!payments) {
    return (
      <p role="alert" className="type-body mt-6 rounded-md border border-warning-500 p-4">
        Stripe did not answer, so payments could not be checked just now. The orders below are safe to work on; an order paid in the last minutes may be missing. Reload to try again.
      </p>
    );
  }
  if (payments.length === 0) return null;
  return (
    <section className="mt-8 rounded-md border border-warning-500 p-4">
      <h2 className="text-xl font-semibold text-text-headline">Paid, but with no order ({payments.length})</h2>
      <p className="mt-1 text-sm text-text-secondary">Money taken with no parcel to send. Open each one in Stripe and refund it.</p>
      <ul className="type-body mt-3 flex flex-col gap-2">
        {payments.map((payment) => (
          <li key={payment.paymentIntentId} className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span>{shopTime(Date.parse(payment.createdAt))}</span>
            <strong>
              {(payment.amount / 100).toFixed(2)} {payment.currency.toUpperCase()}
            </strong>
            <StripePaymentLink paymentId={payment.paymentIntentId} />
          </li>
        ))}
      </ul>
    </section>
  );
}
