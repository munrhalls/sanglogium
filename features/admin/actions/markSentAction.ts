"use server";

import { revalidatePath } from "next/cache";
import { requireOwner, sendOrder } from "@/features/admin/server";
import { readTracking } from "@/features/admin/core/rules/readTracking";
import type { Answer } from "@/features/admin/core/types/adminTypes";

// Marks a paid order as sent and emails its buyer the parcel's number.
export async function markSentAction(orderId: string, tracking: string): Promise<Answer> {
  await requireOwner();
  const number = readTracking(tracking);
  if (!number) return { ok: false, text: "Give the parcel's number: 8 to 40 letters and digits, not a link." };
  const result = await sendOrder(orderId, number);
  revalidatePath("/manager");
  const order = `Order ${orderId.slice(0, 8)}`;
  if (result === "not_to_send") return { ok: false, text: `${order} was not marked: it was sent already, or its money went back.` };
  if (result === "not_emailed") return { ok: false, text: `${order} is marked as sent, but its buyer may not have been emailed. Write to them yourself, or undo it and mark it again.` };
  return { ok: true, text: `${order} is sent. Its buyer was emailed the tracking number.` };
}
