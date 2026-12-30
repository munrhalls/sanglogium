import type { PaymentWithoutOrder } from "@/features/admin/core/types/adminTypes";

const STATE_GUIDE: Record<PaymentWithoutOrder["orderState"], string> = {
  awaiting_payment: "Waiting: refresh and confirm paid order before shipping",
  expired: "Expired: check stock and reconcile before fulfillment",
  missing: "Missing: no linked order, trace by payment ID",
  mismatch: "Mismatch: pause fulfillment and reconcile the paid amount and currency with the order",
};

export function PaymentsWithoutOrderTable({ payments }: { payments: PaymentWithoutOrder[] }) {
  if (payments.length === 0) {
    return <p className="mt-4">No payments need review in this period</p>;
  }
  return (
    <table className="mt-4 w-full border-collapse">
      <thead>
        <tr className="border-b text-left">
          <th className="py-2 pr-4">Intent created (UTC)</th>
          <th className="py-2 pr-4">Amount</th>
          <th className="py-2 pr-4">Payment</th>
          <th className="py-2 pr-4">State</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((p) => (
          <tr key={p.paymentIntentId} className="border-b">
            <td className="py-2 pr-4">{p.createdAt.slice(0, 16).replace("T", " ")}</td>
            <td className="py-2 pr-4">
              {p.currency === "pln"
                ? `${(p.amount / 100).toFixed(2)} PLN`
                : `${p.amount} ${p.currency.toUpperCase()} (minor units)`}
            </td>
            <td className="py-2 pr-4">
              <a
                href={`https://dashboard.stripe.com/${p.liveMode ? "" : "test/"}payments/${p.paymentIntentId}`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {p.paymentIntentId}
              </a>{" "}
              <span className="text-sm text-gray-600">({p.liveMode ? "live" : "test"})</span>
            </td>
            <td className="py-2 pr-4">
              {STATE_GUIDE[p.orderState]}
              {p.expectedGrosz !== undefined && ` Expected ${(p.expectedGrosz / 100).toFixed(2)} PLN.`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
