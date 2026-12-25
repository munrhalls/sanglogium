"use server";

import { revalidatePath } from "next/cache";
import { NAME_MAX_LENGTH, requireSession, updateUserName } from "@/features/auth/server";

export async function updateNameAction(formData: FormData) {
  await requireSession();
  const name = (formData.get("name") as string)?.trim();
  if (!name) return { error: "Name cannot be empty." };
  if (name.length > NAME_MAX_LENGTH) return { error: `Name can have at most ${NAME_MAX_LENGTH} characters.` };

  await updateUserName(name);
  revalidatePath("/account");

  return { success: true, name };
}
