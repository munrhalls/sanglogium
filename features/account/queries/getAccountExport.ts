import type { OrderHistoryPorts, ProfilePorts } from "@/features/account/core/ports";
import type { AccountPerson } from "@/features/account/core/types/accountTypes";
import { ordersPaidBy } from "./ordersPaidBy";

export async function getAccountExport(
  ports: { profile: ProfilePorts; orderHistory: OrderHistoryPorts },
  user: AccountPerson,
) {
  const [profile, orders, paidOrders] = await Promise.all([
    ports.profile.getFullUserProfile(user.id),
    ports.orderHistory.getAllUserOrdersFull(user.id),
    ordersPaidBy(ports, user),
  ]);

  return {
    userId: user.id,
    profile,
    paidOrders,
    orders: orders || [],
    exportedAt: new Date().toISOString(),
  };
}
