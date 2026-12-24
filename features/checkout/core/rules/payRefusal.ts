import type { PayResponse } from "@/features/checkout/core/types/checkoutTypes";

// One plain sentence for each reason a Pay is refused.
export function payRefusalSentence(refusal: Extract<PayResponse, { ok: false }>): string {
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
    case "total_changed":
      return `The price changed. The new total is ${((refusal.total ?? 0) / 100).toFixed(2)} zł. Please review it and pay again.`;
    case "paid_already":
      return "This order is already paid.";
    case "processing":
      return "Your last payment is still processing. Please wait a moment.";
    case "too_many_units":
      return "At most 5 items per order.";
    case "too_many_holds":
      return "You have too many unfinished checkouts. Please finish one or wait 15 minutes.";
    default:
      return "Payment could not start. Please try again.";
  }
}
