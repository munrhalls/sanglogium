import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";
import type { Address } from "@/features/address";

// addressKey must already be validated by the caller (isValidAddressKey in the account slice addressInput rules).
// The address keeps its place in the list. false: it is gone, for example removed in another tab, and nothing was written.
export async function replaceProfileAddress(
  profileId: string,
  addressKey: string,
  address: { _key: string } & Address,
): Promise<boolean> {
  const [profile] = await backendClient
    .transaction()
    // Setting an entry of a list that does not exist yet would make Sanity create something that is not a list.
    .patch(profileId, (patch) => patch.setIfMissing({ addresses: [] }))
    .patch(profileId, (patch) => patch.set({ [`addresses[_key=="${addressKey}"]`]: address }))
    .commit<{ addresses: { _key: string }[] }>({ returnDocuments: true });
  return profile.addresses.some((saved) => saved._key === addressKey);
}
