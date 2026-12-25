"use server";

import type { PaidOrder } from "@/features/checkout";
import { findOrders, requireOwner } from "@/features/admin/server";

// An action, not an address: buyers' names and emails never enter a URL, a log or the browser's history.
export async function findOrdersAction(query: string): Promise<PaidOrder[]> {
  await requireOwner();
  return findOrders(query);
}
