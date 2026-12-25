// Reads the checkout's tables (features/checkout/adapters/turso/schema.sql) and never writes them.
import type { Db, SalesReader } from "@/features/analytics/core/ports";
import type { SalesFacts } from "@/features/analytics/core/types/analyticsTypes";

export function createSalesReader(db: Db): SalesReader {
  return {
    async read(sinceMs) {
      const [lines, money, offers] = await db.batch(
        [
          {
            sql: "select o.id, o.paid_at, o.total_grosz, l.offer_id, l.title, l.unit_grosz, l.qty from orders o join order_lines l on l.order_id = o.id where o.state = 'paid' and o.paid_at >= ? order by o.paid_at, o.id, l.offer_id",
            args: [sinceMs],
          },
          {
            sql: "select order_id, at, amount_grosz from money where kind <> 'charge' and at >= ? order by at, id",
            args: [sinceMs],
          },
          { sql: "select id, free from offers", args: [] },
        ],
        "read",
      );

      const orders = new Map<string, SalesFacts["orders"][number]>();
      for (const row of lines.rows) {
        const id = String(row.id);
        let order = orders.get(id);
        if (!order) {
          order = {
            id,
            paidAt: Number(row.paid_at),
            totalGrosz: Number(row.total_grosz),
            lines: [],
          };
          orders.set(id, order);
        }
        order.lines.push({
          productId: String(row.offer_id),
          title: String(row.title),
          unitGrosz: Number(row.unit_grosz),
          qty: Number(row.qty),
        });
      }

      return {
        orders: [...orders.values()],
        moneyBack: money.rows.map((row) => ({
          orderId: String(row.order_id),
          at: Number(row.at),
          grosz: Number(row.amount_grosz),
        })),
        left: offers.rows.map((row) => ({
          productId: String(row.id),
          units: Number(row.free),
        })),
      };
    },
  };
}
