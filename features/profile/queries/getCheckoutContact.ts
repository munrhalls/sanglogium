import "server-only";
import { readAddress, type Address } from "@/features/address";
import type { AddressBookPorts, GetSession } from "@/features/profile/core/ports";

// What the checkout's address step fills in for a signed-in buyer: the account's email, and the first saved address a
// courier can use, else the account's name. Null for a guest. Null too when the account cannot be read, because a
// prefill must never stop a purchase.
export async function getCheckoutContact(
  { addressBook }: { addressBook: AddressBookPorts },
  getSession: GetSession
): Promise<{ email: string; address: Partial<Address> } | null> {
  try {
    const session = await getSession();
    if (!session) return null;
    const { email, name } = session.user;

    for (const saved of await addressBook.getSavedAddresses(session.userId)) {
      const reading = readAddress(saved);
      if (reading.ok) return { email, address: reading.address };
    }

    const words = name.trim().split(/\s+/);
    const lastName = words.length > 1 ? words.pop() : "";
    return { email, address: { firstName: words.join(" "), lastName } };
  } catch (error) {
    console.error("[PROFILE] No checkout prefill:", error);
    return null;
  }
}
