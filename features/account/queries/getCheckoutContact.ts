import "server-only";
import { readAddress, type Address } from "@/features/address";
import type { AddressBookPorts, SignInPorts } from "@/features/account/core/ports";

// What the checkout's address step fills in for a signed-in buyer: the account's email, and the first saved address a
// courier can use, else the account's name. Null for a guest. Null too when the account cannot be read, because a
// prefill must never stop a purchase.
export async function getCheckoutContact(ports: {
  signIn: SignInPorts;
  addressBook: AddressBookPorts;
}): Promise<{ email: string; address: Partial<Address> } | null> {
  try {
    const session = await ports.signIn.getSession();
    if (!session) return null;
    const { email, name } = session.user;

    const profile = await ports.addressBook.getUserAddresses(session.userId);
    for (const saved of profile?.addresses ?? []) {
      const reading = readAddress(saved);
      if (reading.ok) return { email, address: reading.address };
    }

    const words = name.trim().split(/\s+/);
    const lastName = words.length > 1 ? words.pop() : "";
    return { email, address: { firstName: words.join(" "), lastName } };
  } catch (error) {
    console.error("[ACCOUNT] No checkout prefill:", error);
    return null;
  }
}
