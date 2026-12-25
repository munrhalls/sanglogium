"use server";

import { revalidatePath } from "next/cache";
import { requireOwner, undoSent } from "@/features/admin/server";
import type { Answer } from "@/features/admin/core/types/adminTypes";

// Takes back a parcel marked by mistake, so the order is to send again.
export async function undoSentAction(orderId: string): Promise<Answer> {
  await requireOwner();
  const undone = await undoSent(orderId);
  revalidatePath("/manager");
  const order = `Order ${orderId.slice(0, 8)}`;
  if (!undone) return { ok: false, text: `${order} was not marked as sent.` };
  return { ok: true, text: `${order} is to send again. Its buyer still has the email with the old number; marking it again sends a new one.` };
}
