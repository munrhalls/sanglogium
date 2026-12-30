"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/features/auth/server";
import { getProfileIdByAuthId, replaceProfileAddress } from "@/features/profile/server";
import { isValidAddressKey, parseAddress } from "@/features/account/core/rules/addressInput";

export async function updateAddressAction(addressKey: string, formData: FormData) {
  const session = await requireSession();
  if (!isValidAddressKey(addressKey)) return { error: "Invalid address." };

  const parsed = parseAddress(formData);
  if ("error" in parsed) return parsed;

  const profile = await getProfileIdByAuthId(session.userId);
  if (!profile?._id) {
    return { error: "Profile not found." };
  }

  const updatedAddress = { _key: addressKey, ...parsed };

  const saved = await replaceProfileAddress(profile._id, addressKey, updatedAddress);
  revalidatePath("/account/addresses");
  if (!saved) return { error: "This address was removed in the meantime, so nothing was saved." };

  return { success: true };
}
