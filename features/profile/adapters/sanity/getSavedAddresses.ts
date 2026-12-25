import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";

// The saved addresses as they are stored, oldest first. Whoever uses one checks it first.
export async function getSavedAddresses(authId: string): Promise<unknown[]> {
  const addresses = await backendClient.fetch<unknown[] | null>(
    `*[_type == "userProfile" && authId == $authId][0].addresses`,
    { authId }
  );
  return addresses ?? [];
}
