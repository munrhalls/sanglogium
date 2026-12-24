"use server";

import { revalidatePath } from "next/cache";
import { requireOwner, addUnits } from "@/features/admin/server";
import { productExists } from "@/features/checkout/server";

// The add-units form. Answers with the sentence the form shows.
export async function addUnitsAction(_previous: string, form: FormData): Promise<string> {
  await requireOwner();
  const productId = String(form.get("productId") ?? "").trim();
  const units = String(form.get("units") ?? "").trim();
  const n = units ? Number(units) : Number.NaN;
  if (!productId || !Number.isSafeInteger(n)) return "Refused: give a product id and a whole number.";
  if (!(await productExists(productId))) return "No product has that id.";
  try {
    const free = await addUnits(productId, n);
    revalidatePath("/manager");
    return `${productId}: ${free} free now.`;
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return `Refused. Held or sold units can't be removed. (${why})`;
  }
}
