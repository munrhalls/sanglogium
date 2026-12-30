'use client'

import { isTestMode } from '@/features/checkout/core/definitions/stripeMode'
import { useState } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { initCheckoutSessionAction } from '@/features/checkout/actions/initCheckoutSessionAction'
import { MAX_UNITS_PER_ORDER } from '@/features/checkout/core/definitions/orderLimits'

interface CheckoutButtonProps {
  basketData?: Array<{
    productId: string;
    quantity: number;
    price_data: { currency: string; unit_amount: number };
    availableStock?: number;
    parcel?: {
      length: number;
      width: number;
      height: number;
      weight: number;
      distance_unit: string;
      mass_unit: string;
    };
  }>;
  disabled?: boolean;
}

export function CheckoutButton({
  basketData,
  disabled: propDisabled,
}: CheckoutButtonProps) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const allOutOfStock = basketData?.every((item) => item.availableStock === 0) ?? false;
  const units = basketData?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const unitsOver = Math.max(0, units - MAX_UNITS_PER_ORDER);
  const disabled = propDisabled || !basketData || basketData.length === 0 || allOutOfStock || unitsOver > 0 || isProcessing

  const handleCheckout = async () => {
    if (!basketData || basketData.length === 0) {
      setError('Basket is empty')
      return
    }

    setIsProcessing(true)
    setError(null)

    try {
      // Transform basketData to minimal payload format
      const items = basketData.map(item => ({
        productId: item.productId,
        quantity: item.quantity
      }))

      await initCheckoutSessionAction(items)
    } catch (err) {
      unstable_rethrow(err)
      setError('Checkout could not open. Check your connection and try again.')
      setIsProcessing(false)
    }
  }

  return (
    <>
      <button
        data-testid="checkout-button"
        onClick={handleCheckout}
        disabled={disabled}
        aria-disabled={disabled}
        className={`btn-primary w-full px-6 py-3 ${
          disabled ? 'opacity-40 cursor-not-allowed' : ''
        }`}
      >
        {isProcessing ? (
          <span className="flex items-center justify-center gap-2">
            <span
              data-testid="loading-spinner"
              className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"
            />
            Processing...
          </span>
        ) : (
          isTestMode ? 'Test checkout' : 'Checkout'
        )}
      </button>

      {unitsOver > 0 && (
        <p className="mt-2 type-caption text-error-500" role="status">
          An order holds at most {MAX_UNITS_PER_ORDER} items. Remove {unitsOver} to check out.
        </p>
      )}

      {error && (
        <p className="mt-2 text-sm text-error-500" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
