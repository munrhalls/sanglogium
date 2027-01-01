import { Loader } from "@/features/basket";
import { BasketCheckout, BasketTotalRefusal } from "@/features/checkout";
import { BasketQuantityRefusal } from "@/features/checkout";
import { BasketInvalidRefusal } from "@/features/checkout";
import { BasketUnconfirmedRefusal } from "@/features/checkout";
import { Suspense } from "react";
import Shelf from "@/platform/design/ui/Shelf";

export const metadata = { title: "Your Basket — Sang Logium" };

export default async function BasketPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  return (
    <Shelf data-testid="basket-page" className="py-20">
      <div className="mt-12 mb-8 text-center lg:text-left">
        <h1 className="type-section-hed uppercase tracking-widest">
          Basket
        </h1>
      </div>
      {error === "out_of_stock" ? (
        <p role="alert" className="type-body text-error-500 mb-6">
          Stock changed during checkout. Review the available quantities below before continuing.
        </p>
      ) : null}
      {error === "invalid_total" ? <BasketTotalRefusal /> : null}
      {error === "excessive_quantity" ? <BasketQuantityRefusal /> : null}
      {error === "invalid_basket" ? <BasketInvalidRefusal /> : null}
      {error === "missing_intent" ? <BasketUnconfirmedRefusal /> : null}
      {error === "no_active_intent" ? <BasketUnconfirmedRefusal /> : null}
      {error === "intent_mismatch" ? <BasketUnconfirmedRefusal /> : null}
      <Suspense fallback={<Loader />}>
        <BasketCheckout />
      </Suspense>
    </Shelf>
  );
}
