import { basketFault } from "@/features/checkout/core/rules/goods";
import { redirect } from "next/navigation";
import type { CheckoutSessions } from "@/features/checkout/core/ports";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";

export async function getAddressPageData(ports: {
  sessions: CheckoutSessions;
}): Promise<{ initialAddress: CheckoutSession["address"]; initialEmail: CheckoutSession["email"] }> {
  const session = await ports.sessions.getCheckoutSession();

  // Guard: Redirect to basket if session.basket is missing
  if (!session.basket || session.basket.length === 0) {
    console.log("[ADDRESS PAGE] No basket in session, redirecting to basket");
    redirect("/basket");
  }

  const fault = basketFault(session.basket);
  if (fault) redirect(`/basket?error=${fault}`);

  return { initialAddress: session.address, initialEmail: session.email };
}
