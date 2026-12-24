"use client";

import { useEffect } from "react";
import { finishCheckoutAction } from "@/features/checkout/actions/finishCheckoutAction";
import { forgetIdemKeys } from "@/features/checkout/state/idemKey";
import { ClearBoughtBasket } from "./ClearBoughtBasket";

export function FinishCheckout({ orderId }: { orderId: string }) {
  useEffect(() => {
    forgetIdemKeys();
    void finishCheckoutAction(orderId);
  }, [orderId]);
  return <ClearBoughtBasket />;
}
