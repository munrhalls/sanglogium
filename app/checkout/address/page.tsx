import { getAddressPageData } from "@/features/checkout/server";
import { getCheckoutContact } from "@/features/account/server";
import { AddressForm } from "@/features/checkout";

export default async function Page() {
  const { initialAddress, initialEmail } = await getAddressPageData();
  // A buyer who has not filled this step yet starts from their account.
  const contact = initialAddress ? null : await getCheckoutContact();

  return (
    <AddressForm
      initialAddress={initialAddress ?? contact?.address}
      initialEmail={initialEmail ?? contact?.email}
    />
  );
}
