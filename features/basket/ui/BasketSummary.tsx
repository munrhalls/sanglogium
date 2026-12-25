"use client";
import React from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Price } from "@/platform/design/ui/Price";

// The price in zloty, or why there is none yet.
export type ShippingEstimate = number | "loading" | "unknown";

interface BasketSummaryProps {
  itemCount: number;
  subtotal: number;
  basketData?: Array<{ productId: string; quantity: number; price_data: { currency: string; unit_amount: number }; availableStock?: number }>;
  shippingCost: ShippingEstimate;
  renderCheckout: RenderCheckout;
}

export type RenderCheckout = (basketData: BasketSummaryProps["basketData"], disabled: boolean) => React.ReactNode;

export default function BasketSummary({ itemCount, subtotal, basketData, shippingCost, renderCheckout }: BasketSummaryProps) {
  const total = typeof shippingCost === "number" ? subtotal + shippingCost : subtotal;

  return (
    <>
      <h2 className="type-section-sub border-b border-border-primary pb-2 mb-3 lg-touch:pb-4 lg-touch:mb-6 lg-desktop:pb-4 lg-desktop:mb-6">
        Basket Summary
      </h2>

      <div className="space-y-2 lg-touch:space-y-3 lg-desktop:space-y-3">
        <div className="flex justify-between items-baseline gap-4">
          <div className="type-caption whitespace-nowrap">Subtotal ({itemCount} item{itemCount !== 1 ? 's' : ''})</div>
          <Price value={subtotal} className="whitespace-nowrap tabular-nums" />
        </div>

        <div className="flex justify-between items-baseline gap-4">
          <div className="type-caption whitespace-nowrap">Shipping (estimated)</div>
          {typeof shippingCost === "number" ? (
            <Price value={shippingCost} className="whitespace-nowrap tabular-nums" />
          ) : (
            <span className="type-caption whitespace-nowrap">
              {shippingCost === "loading" ? "Calculating..." : "Calculated at checkout"}
            </span>
          )}
        </div>

        {0 > 0 && (
          <div className="flex justify-between items-baseline gap-4">
            <div className="type-caption whitespace-nowrap">Tax</div>
            <Price value={0} className="whitespace-nowrap" />
          </div>
        )}

        <div className="border-t border-border-primary pt-3 mt-1 mb-3 lg-touch:pt-4 lg-touch:mb-6 lg-desktop:pt-4 lg-desktop:mb-6">
          <div className="flex justify-between items-baseline gap-4">
            <div className="type-section-sub whitespace-nowrap">Total</div>
            <span className="text-text-accent font-bold text-spotlight whitespace-nowrap">
              <Price value={total} className="tabular-nums" />
            </span>
          </div>
          <div className="type-caption mt-1 mb-2 lg-touch:mb-4 lg-desktop:mb-4">Including VAT</div>
        </div>
      </div>

      <div>
        {renderCheckout(basketData, itemCount === 0)}

        <Link
          href="/"
          className="hidden lg-touch:block lg-desktop:block btn-secondary text-center mt-3 py-3 w-full"
        >
          <ArrowLeftIcon size={16} className="inline mr-2" />
          Continue Shopping
        </Link>
      </div>
    </>
  );
}
