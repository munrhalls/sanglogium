"use client";

import { useState } from "react";
import type { PaidOrder } from "@/features/checkout";
import { readTracking } from "@/features/admin/core/rules/readTracking";
import { textHolds } from "@/features/admin/core/rules/textHolds";
import { DeskContext, type Desk } from "@/features/admin/state/desk";
import { OrdersBoard } from "./OrdersBoard";

const noStock: Desk["setShelf"] = async () => ({ ok: false, text: "Stock is on its own page." });

// The owner's orders page on made-up orders. Changes live in this browser tab and end with a reload.
export function DemoOrders({ orders: start }: { orders: PaidOrder[] }) {
  const [orders, setOrders] = useState(start);
  const setSent = (id: string, sent: PaidOrder["sent"]) =>
    setOrders((before) => before.map((order) => (order.id === id ? { ...order, sent } : order)));

  const desk: Desk = {
    demo: true,
    find: async (query) => orders.filter((order) => textHolds(`${order.id} ${order.name} ${order.email}`, query)),
    markSent: async (id, text) => {
      const tracking = readTracking(text);
      if (!tracking) return { ok: false, text: "Give the parcel's number: 8 to 40 letters and digits, not a link." };
      setSent(id, { tracking, at: Date.now(), emailed: true });
      return { ok: true, text: `Order ${id.slice(0, 8)} is sent. In the real shop its buyer now gets the tracking number by email.` };
    },
    undoSent: async (id) => {
      setSent(id, null);
      return { ok: true, text: `Order ${id.slice(0, 8)} is to send again.` };
    },
    setShelf: noStock,
  };

  return (
    <DeskContext value={desk}>
      <OrdersBoard orders={orders} />
    </DeskContext>
  );
}
