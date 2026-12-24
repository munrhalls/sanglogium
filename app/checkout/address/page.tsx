import { getAddressPageData } from "@/features/checkout/server";
import { AddressForm } from "@/features/checkout";

export default async function Page() {
  const { initialAddress, initialEmail } = await getAddressPageData();

  return <AddressForm initialAddress={initialAddress} initialEmail={initialEmail} />;
}
