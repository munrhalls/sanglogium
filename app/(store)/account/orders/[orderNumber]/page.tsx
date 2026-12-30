import { verifySession } from "@/features/auth/server";
import { getOrderDetail, OrderDetailView } from "@/features/account/server";

export const metadata = { title: "Your Order — Sang Logium" };

interface OrderDetailPageProps {
  params: Promise<{ orderNumber: string }>;
}

export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const { orderNumber } = await params;
  const session = await verifySession();

  const order = await getOrderDetail(orderNumber, session.user);

  return <OrderDetailView order={order} />;
}
