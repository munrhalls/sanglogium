import type { PaymentWithoutOrder } from "@/features/admin/core/types/adminTypes";
import { shopTime } from "@/features/admin/core/rules/shopText";
import { StripePaymentLink } from "./StripePaymentLink";

// Payments of the last 30 days that have no paid order. Null: they could not be checked.
export function PaymentsWithoutOrder({ payments }: { payments: PaymentWithoutOrder[] | null }) {
  if (!payments) {
    return (
      <p role="alert" className="type-body mt-6 rounded-md border border-warning-500 p-4">
        Payments could not be checked just now. The orders below are safe to work on; an order paid in the last minutes may be missing. Reload to try again.
      </p>
    );
  }
  return (
    <>
      <PaymentList
        title="Paid, but with no order"
        note="Money taken with no parcel to send. Open each one in Stripe and refund it."
        payments={payments.filter((payment) => !payment.orderWaits)}
      />
      <PaymentList
        title="Paid, but the order is not confirmed yet"
        note="Do not refund it: the order is there, and the shop could not confirm it just now. Reload in a few minutes."
        payments={payments.filter((payment) => payment.orderWaits)}
      />
    </>
  );
}

function PaymentList({ title, note, payments }: { title: string; note: string; payments: PaymentWithoutOrder[] }) {
  if (payments.length === 0) return null;
  return (
    <section className="mt-8 rounded-md border border-warning-500 p-4">
      <h2 className="text-xl font-semibold text-text-headline">
        {title} ({payments.length})
      </h2>
      <p className="mt-1 text-sm text-text-secondary">{note}</p>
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
