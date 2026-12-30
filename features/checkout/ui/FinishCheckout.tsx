"use client";

import { useEffect, useState } from "react";
import { finishOpenCheckout } from "@/features/checkout/state/idemKey";
import type { Receipt } from "@/features/checkout/core/types/checkoutTypes";
import { useBasketStore } from "@/features/basket";

export function FinishCheckout({ orderId, lines }: Pick<Receipt, "orderId" | "lines">) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void finishOpenCheckout(orderId).then((clearBasket) => {
      if (!active || !clearBasket) return;
      const paid = lines.map(({ offerId, qty }) => ({ productId: offerId, quantity: qty }));
      useBasketStore.getState().clearIfPurchased(paid);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [orderId, lines, attempt]);

  if (!failed) return null;
  return (
    <div role="alert" className="card-base space-y-3">
      <p>Payment confirmed. We couldn’t finish updating your basket. You don’t need to pay again.</p>
      <button type="button" className="btn-secondary px-4 py-2" onClick={() => setAttempt(n => n + 1)}>
        Retry basket update
      </button>
    </div>
  );
}
