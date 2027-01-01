import type { BuyerOrder } from "@/features/checkout";
import type { OrderHistoryPorts } from "@/features/account/core/ports";
import type { AccountPerson } from "@/features/account/core/types/accountTypes";

// Checkout keeps an email on every order. Only a confirmed email proves that the orders placed with it are this person's.
export async function ordersPaidBy(ports: { orderHistory: OrderHistoryPorts }, user: AccountPerson): Promise<BuyerOrder[]> {
  return user.emailVerified ? ports.orderHistory.ordersOf(user.email) : [];
}
