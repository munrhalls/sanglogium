"use client";

import type { PaidOrder } from "@/features/checkout";
import type { Answer } from "@/features/admin/core/types/adminTypes";
import { OrderCard } from "./OrderCard";

type OrderListProps = {
  title: string;
  note?: string | null;
  empty?: string;
  orders: PaidOrder[];
  onAnswer: (answer: Answer) => void;
};

export function OrderList({ title, note, empty, orders, onAnswer }: OrderListProps) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold text-text-headline">
        {title} ({orders.length})
      </h2>
      {note && orders.length > 0 && <p className="mt-1 text-sm text-text-secondary">{note}</p>}
      {orders.length === 0 && <p className="type-body mt-3">{empty}</p>}
      <ul className="mt-4 flex flex-col gap-4">
        {orders.map((order) => (
          <OrderCard key={order.id} order={order} onAnswer={onAnswer} />
        ))}
      </ul>
    </section>
  );
}
