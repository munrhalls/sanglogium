import type { PaymentWithoutOrder } from "@/features/admin/core/types/adminTypes";
import { shopTime } from "@/features/admin/core/rules/shopText";
import { StripePaymentLink } from "./StripePaymentLink";

const LISTS: { state: PaymentWithoutOrder["orderState"]; title: string; note: string }[] = [
  {
    state: "missing",
    title: "Paid, but with no order",
    note: "Money taken with no parcel to send. Open each one in Stripe and refund it.",
  },
  {
    state: "awaiting_payment",
    title: "Paid, but the order is not confirmed yet",
    note: "Do not refund it: the order is there, and the shop could not confirm it just now. Reload in a few minutes.",
  },
  {
    state: "expired",
    title: "Paid, but the order had expired",
    note: "Check the stock and the payment in Stripe before you send or refund anything.",
  },
  {
    state: "mismatch",
    title: "Paid, but not the order's amount",
    note: "Do not send the order yet: compare the paid amount and currency with the order first.",
  },
];

// Payments of the last 30 days that have no paid order. Null: they could not be checked.
export function PaymentsWithoutOrder({ payments }: { payments: PaymentWithoutOrder[] | null }) {
  if (!payments) {
    return (
      <p role="alert" className="type-body mt-6 rounded-md border border-warning-500 p-4">
        Payments could not be checked just now. The orders below are safe to work on; an order paid in the last minutes may be missing. Reload to try again.
      </p>
    );
  }
  return LISTS.map(({ state, title, note }) => (
    <PaymentList key={state} title={title} note={note} payments={payments.filter((payment) => payment.orderState === state)} />
  ));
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
              {payment.currency === "pln"
                ? `PLN ${(payment.amount / 100).toFixed(2)}`
                : `${payment.amount} ${payment.currency.toUpperCase()} (minor units)`}
            </strong>
            {payment.expectedGrosz !== undefined && <span>Order total: PLN {(payment.expectedGrosz / 100).toFixed(2)}</span>}
            <StripePaymentLink paymentId={payment.paymentIntentId} live={payment.liveMode} />
          </li>
        ))}
      </ul>
    </section>
  );
}
