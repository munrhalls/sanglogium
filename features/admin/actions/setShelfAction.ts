"use server";

import { revalidatePath } from "next/cache";
import { requireOwner, setShelf } from "@/features/admin/server";
import type { Answer } from "@/features/admin/core/types/adminTypes";

// Saves how many units of a product the owner counted. seen: the count their page showed.
export async function setShelfAction(offerId: string, seen: number, count: string): Promise<Answer> {
  await requireOwner();
  if (!/^\d{1,5}$/.test(count.trim())) return { ok: false, text: "give a whole number of units, 0 or more." };
  const result = await setShelf(offerId, seen, Number(count));
  revalidatePath("/manager/stock");
  if (result === "changed") return { ok: false, text: "not saved, the stock changed since you opened this page. Check the new numbers and save again." };
  if (result === "reserved") return { ok: false, text: "not saved, that is fewer than the units reserved for orders and open checkouts. To stop selling it, save the reserved number and refund the orders you can not fill. Count it again tomorrow: a checkout left unpaid gives its units back." };
  return { ok: true, text: `${Number(count)} on the shelf.` };
}
