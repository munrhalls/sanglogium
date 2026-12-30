import { getShippingPageData } from "@/features/checkout/server";
import { ShippingStep } from "@/features/checkout";

export const metadata = { title: "Checkout: Shipping — Sang Logium" };

export default async function Page() {
  const data = await getShippingPageData();

  if (data.kind === "error") {
    return <ShippingStep shippingOptions={[]} error={data.error} />;
  }

  return <ShippingStep shippingOptions={data.shippingOptions} savedRateId={data.savedRateId} />;
}
