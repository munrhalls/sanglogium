import type { BuyerOrder } from "@/features/checkout";
import type { OrderDetail, UserOrderSummary } from "@/features/account/core/types/accountTypes";

// An order paid at checkout, in the shape the order pages show.

// The same short number the confirmation page and the shop's owner see.
export const orderNumberOf = (order: BuyerOrder): string => order.id.slice(0, 8);

export function toOrderSummary(order: BuyerOrder): UserOrderSummary {
  return {
    orderNumber: orderNumberOf(order),
    status: "paid",
    pricing: { total: order.totalGrosz, currency: "PLN" },
    dates: { orderedAt: new Date(order.paidAt).toISOString() },
  };
}

export function toOrderDetail(order: BuyerOrder): OrderDetail {
  const subtotal = order.lines.reduce((sum, line) => sum + line.unitGrosz * line.qty, 0);
  const { street, streetNumber, postalCode, city, regionCode } = order.shipTo;
  return {
    ...toOrderSummary(order),
    status: "paid",
    items: order.lines.map((line) => ({
      _type: "orderItem",
      _key: line.offerId,
      name: line.title,
      quantity: line.qty,
      price: line.unitGrosz,
      subtotal: line.unitGrosz * line.qty,
    })),
    shippingAddress: { name: order.name, line1: `${street} ${streetNumber}`, postalCode, city, country: regionCode, phone: order.phone },
    // The code of the delivery service starts with the courier: "dpd_dpdclassic".
    shippingMethod: { name: order.shipMethod.split("_")[0].toUpperCase() },
    pricing: { subtotal, shipping: order.totalGrosz - subtotal, total: order.totalGrosz, currency: "PLN" },
  };
}
