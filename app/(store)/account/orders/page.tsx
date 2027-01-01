import { verifySession } from "@/features/auth/server";
import { getOrders, OrdersView } from "@/features/account/server";

export const metadata = { title: "Your Orders — Sang Logium" };

export default async function OrdersPage() {
  const session = await verifySession();

  const orders = await getOrders(session.user);

  return <OrdersView orders={orders} email={session.user.email} />;
}
