import type { PaidOrder } from "@/features/checkout";

const zloty = (grosz: number) => `${(grosz / 100).toFixed(2)} PLN`;

export function PaidOrdersTable({ orders }: { orders: PaidOrder[] }) {
  if (orders.length === 0) {
    return <p className="mt-4">No paid orders in the last 30 days.</p>;
  }
  return (
    <table className="mt-4 w-full border-collapse text-sm">
      <thead>
        <tr className="border-b text-left">
          <th className="py-2 pr-4">Order reference</th>
          <th className="py-2 pr-4">Paid at (UTC)</th>
          <th className="py-2 pr-4">Total</th>
          <th className="py-2 pr-4">Lines</th>
          <th className="py-2 pr-4">Ship to</th>
          <th className="py-2 pr-4">Phone</th>
          <th className="py-2 pr-4">Email</th>
          <th className="py-2 pr-4">Shipping method</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id} className="border-b align-top">
            <td className="py-2 pr-4 max-w-[12rem] font-mono whitespace-normal [overflow-wrap:anywhere] select-all">{order.id}</td>
            <td className="py-2 pr-4">{new Date(order.paidAt).toISOString().slice(0, 16).replace("T", " ")}</td>
            <td className="py-2 pr-4">{zloty(order.totalGrosz)}</td>
            <td className="py-2 pr-4">
              {order.lines.map((line) => (
                <div key={line.offerId}>{line.qty} × {line.title}</div>
              ))}
            </td>
            <td className="py-2 pr-4">
              <div>{order.name}</div>
              <div>{order.shipTo.street} {order.shipTo.streetNumber}</div>
              <div>{order.shipTo.postalCode} {order.shipTo.city}, {order.shipTo.regionCode}</div>
            </td>
            <td className="py-2 pr-4">{order.phone}</td>
            <td className="py-2 pr-4">{order.email}</td>
            <td className="py-2 pr-4">{order.shipMethod}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
