import { getSession } from "@/features/auth/server";
import { AddressForm } from "@/features/checkout";
import { getAddressPageData } from "@/features/checkout/server";
import { getCheckoutContact } from "@/features/profile/server";

export const metadata = { title: "Checkout: Address — Sang Logium" };

export default async function Page() {
  const { initialAddress, initialEmail } = await getAddressPageData();
  // A buyer who has not filled this step yet starts from their account.
  const contact = initialAddress ? null : await getCheckoutContact(getSession);

  return (
    <AddressForm
      initialAddress={initialAddress ?? contact?.address}
      initialEmail={initialEmail ?? contact?.email}
    />
  );
}
