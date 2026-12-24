"use client";

import { useEffect, useState } from "react";
import { finishCheckoutAction } from "@/features/checkout/actions/finishCheckoutAction";
import { forgetIdemKeys } from "@/features/checkout/state/idemKey";
import { ClearBoughtBasket } from "./ClearBoughtBasket";

export function FinishCheckout({ orderId }: { orderId: string }) {
  // Only the open order's receipt empties the basket; an old one leaves it alone.
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    forgetIdemKeys();
    void finishCheckoutAction(orderId).then((done) => {
      if (done) setFinished(true);
    });
  }, [orderId]);
  return finished ? <ClearBoughtBasket /> : null;
}
