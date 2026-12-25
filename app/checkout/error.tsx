"use client";

import { useEffect } from "react";
import { ErrorPanel } from "@/platform/design/ui/ErrorPanel";

export default function CheckoutError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Checkout page error:", error);
  }, [error]);

  return (
    <ErrorPanel
      message="We could not complete this step. Your basket is saved."
      back={{ href: "/basket", label: "Back to basket" }}
    />
  );
}
