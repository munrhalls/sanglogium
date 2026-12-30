import { MAX_UNITS_PER_ORDER } from "@/features/checkout/core/definitions/orderLimits"

export function BasketQuantityRefusal() {
  return (
    <p className="type-body text-error-500 mb-6" role="alert">
      An order holds at most {MAX_UNITS_PER_ORDER} items. Reduce the quantity to continue.
    </p>
  )
}
