import type { PayResponse } from "@/features/checkout/core/types/checkoutTypes";
import { MAX_UNITS_PER_ORDER } from "@/features/checkout/core/definitions/orderLimits";
import { formatPrice } from "@/platform/utils/price";

type Refusal = Extract<PayResponse, { ok: false }>;

// The robot check or the card form never appeared: usually a blocker in the browser.
export const CHECK_BLOCKED =
  "The security check could not load. Check your connection, turn off any ad blocker for this page, then reload it.";
export const CARD_FORM_BLOCKED =
  "The card form could not load. Check your connection, turn off any ad blocker for this page, then reload it.";

export const PROCESSING_NOTICE =
  "Your payment is still processing. Wait a few minutes and don't pay again. If it is still pending, contact support.";

const FROM_BASKET: ReadonlySet<Refusal["reason"]> = new Set([
  "bad_request",
  "sold",
  "no_price",
  "too_many_units",
] as const);

// Refusals the buyer can only solve from the basket.
export function startsFromBasket(refusal: Refusal): boolean {
  return FROM_BASKET.has(refusal.reason);
}

// One plain sentence for each reason a Pay is refused.
export function payRefusalSentence(refusal: Refusal): string {
  switch (refusal.reason) {
    case "bot":
      return "Please complete the check above, then pay again.";
    case "held": {
      const time = new Date(refusal.heldUntil ?? 0).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      return `Someone is paying for an item in your basket. It's back at ${time} if they don't.`;
    }
    case "sold":
      return "An item in your basket has just sold out.";
    case "checkout_changed":
      return "Checkout changed in another tab. Review the refreshed items and delivery details before paying.";
    case "total_changed":
      return `The price changed. The new total is ${formatPrice(refusal.total ?? 0)}. Please review it and pay again.`;
    case "paid_already":
      return "This order is already paid. Please don’t pay again. Contact support if you can’t open your receipt.";
    case "processing":
      return PROCESSING_NOTICE;
    case "too_many_units":
      return `An order holds at most ${MAX_UNITS_PER_ORDER} items.`;
    case "too_many_holds":
      return "You have too many unfinished checkouts. Please finish one or wait 15 minutes.";
    case "bad_request":
      return "This checkout is no longer open. Your basket is saved, so you can check out again.";
    case "no_price":
      return "An item in your basket can't be bought right now. Please remove it and check out again.";
    default:
      return "Payment could not start. Please try again.";
  }
}

// A paid or processing refusal names its payment, so the buyer can open its result; null for other reasons.
export function paymentRecovery(refusal: Refusal): { paymentId: string | null; message: string } | null {
  if (refusal.reason !== "paid_already" && refusal.reason !== "processing") return null;
  return { paymentId: refusal.paymentId?.trim() || null, message: payRefusalSentence(refusal) };
}
