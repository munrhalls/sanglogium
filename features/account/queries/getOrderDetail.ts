import { notFound } from "next/navigation";
import type { OrderHistoryPorts } from "@/features/account/core/ports";
import { orderNumberOf, toOrderDetail } from "@/features/account/core/rules/paidOrder";
import type { AccountPerson } from "@/features/account/core/types/accountTypes";
import { ordersPaidBy } from "./ordersPaidBy";

export async function getOrderDetail(ports: { orderHistory: OrderHistoryPorts }, orderNumber: string, user: AccountPerson) {
  // Searched among this person's own orders only, so a number copied from someone else finds nothing.
  const paid = (await ordersPaidBy(ports, user)).find((order) => orderNumberOf(order) === orderNumber);
  const order = paid ? toOrderDetail(paid) : await ports.orderHistory.getUserOrderByNumber(orderNumber, user.id);

  if (!order) {
    notFound();
  }

  return order;
}
