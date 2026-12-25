import type { OrderHistoryPorts } from "@/features/account/core/ports";
import { toOrderSummary } from "@/features/account/core/rules/paidOrder";
import type { AccountPerson, UserOrderSummary } from "@/features/account/core/types/accountTypes";
import { ordersPaidBy } from "./ordersPaidBy";

// Newest first: orders from checkout, then the older ones kept in Sanity.
export async function getOrders(ports: { orderHistory: OrderHistoryPorts }, user: AccountPerson): Promise<UserOrderSummary[]> {
  const [paid, older] = await Promise.all([ordersPaidBy(ports, user), ports.orderHistory.getUserOrders(user.id)]);
  return [...paid.map(toOrderSummary), ...older];
}
