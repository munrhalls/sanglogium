"use client";

import { useEffect, useState } from "react";
import { finishCheckoutAction } from "@/features/checkout/actions/finishCheckoutAction";
import { forgetIdemKeys } from "@/features/checkout/state/idemKey";
import type { Receipt } from "@/features/checkout/core/types/checkoutTypes";
import { useBasketStore } from "@/features/basket";

export function FinishCheckout({ orderId, lines }: Pick<Receipt, "orderId" | "lines">) {
  // Only the open order's receipt empties the basket; an old one leaves it alone.
  const [finishedOrder, setFinishedOrder] = useState<string>();
  useEffect(() => {
    forgetIdemKeys();
    void finishCheckoutAction(orderId).then((done) => {
      if (done) setFinishedOrder(orderId);
    });
  }, [orderId]);

  useEffect(() => {
    if (finishedOrder !== orderId) return;
    const paid = lines.map(({ offerId, qty }) => ({ productId: offerId, quantity: qty }));
    useBasketStore.getState().clearIfPurchased(paid);
  }, [finishedOrder, orderId, lines]);
  return null;
}
