"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadStripe, type StripePaymentElementOptions } from "@stripe/stripe-js";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";

import { formatPrice } from "@/platform/utils/price";
import { isTestMode } from "@/features/checkout/core/definitions/stripeMode";
import { useTurnstile } from "@/features/checkout/state/useTurnstile";
import { idemKeyFor } from "@/features/checkout/state/idemKey";
import {
  CARD_FORM_BLOCKED,
  payRefusalSentence,
  startsFromBasket,
} from "@/features/checkout/core/rules/payRefusal";
import type { CheckoutSession, PayResponse } from "@/features/checkout/core/types/checkoutTypes";

let stripePromise: ReturnType<typeof loadStripe> | null = null;
function getStripePromise() {
  if (!stripePromise) {
    // Stripe's test-mode helper would float over the Pay button.
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!, {
      developerTools: { assistant: { enabled: false } },
    });
  }
  return stripePromise;
}

// Brand-aligned Stripe appearance — matches the dark design system
// Tokens sourced from tailwind.config.ts
const stripeAppearance = {
  theme: 'night' as const,
  variables: {
    colorPrimary: '#F6E3D5',       // brand-400 (interactive focus)
    colorBackground: '#2E2E2D',    // surface.elevated (input bg)
    colorText: '#FAEEE6',          // brand-200 (body text)
    colorTextSecondary: '#9A9997', // secondary-500 (placeholders/labels)
    colorDanger: '#EF4444',        // error-500
    borderRadius: '3px',           // tailwind borderRadius.md
    fontFamily: 'Montserrat, system-ui, sans-serif',
    spacingUnit: '4px',
  },
  rules: {
    '.Input': {
      backgroundColor: '#2E2E2D',  // surface.elevated
      border: '1px solid #4A4948', // border.secondary
      color: '#FAEEE6',            // brand-200
    },
    '.Input:focus': {
      border: '1px solid #F6E3D5', // brand-400
      boxShadow: 'none',
    },
    '.Label': {
      color: '#E5E4E2',            // secondary-300
    },
    '.Tab': {
      backgroundColor: '#2E2E2D',
      border: '1px solid #4A4948',
      color: '#9A9997',
    },
    '.Tab:hover': {
      color: '#FAEEE6',
    },
    '.Tab--selected': {
      backgroundColor: '#2E2E2D',
      border: '1px solid #F6E3D5',
      color: '#FAEEE6',
    },
    '.TabIcon--selected': {
      fill: '#F6E3D5',
    },
    '.Block': {
      backgroundColor: '#1A1A19',  // surface.card
      border: '1px solid #4A4948',
    },
  },
};

// The buyer gave name, email, phone and country at the address step: the card form asks for the card only.
const cardOnly: StripePaymentElementOptions = {
  wallets: { link: "never" },
  fields: { billingDetails: { address: { country: "never" } } },
};

const PROCESSING_NOTICE = "Your payment is still processing. Wait a few minutes and don't pay again. If it is still pending, contact support.";
const UNKNOWN_STATUS = "Payment status is unknown. Please don’t pay again. Check the status in this tab.";

const successUrl = (paymentIntentId: string) =>
  `/checkout/success?payment_intent=${encodeURIComponent(paymentIntentId)}`;

interface PaymentFormProps {
  grandTotal: number;
  requestKey: string;
  address: NonNullable<CheckoutSession["address"]>;
  email: string;
  turnstileSiteKey: string;
}

function PaymentFormInner({ grandTotal, requestKey, address, email, turnstileSiteKey }: PaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const { containerRef, token, reset } = useTurnstile(turnstileSiteKey);
  const [isLoading, setIsLoading] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ text: string; toBasket?: boolean; bot?: boolean } | null>(null);
  const [stillProcessing, setStillProcessing] = useState(false);
  const actionRef = useRef<HTMLDivElement>(null);
  const recovering = Boolean(refusal || unconfirmed || stillProcessing);

  useEffect(() => {
    getStripePromise().catch(() => setRefusal({ text: CARD_FORM_BLOCKED }));
  }, []);

  // A bot refusal scrolls to the robot check widget instead (see handlePay).
  useEffect(() => {
    if (refusal && !refusal.bot) actionRef.current?.scrollIntoView({ block: "nearest" });
  }, [refusal]);

  const handlePay = async () => {
    if (!stripe || !elements || isLoading || stillProcessing) return;

    setIsLoading(true);
    setRefusal(null);
    let leaving = false;
    let tokenSent = false;
    let confirming = unconfirmed;

    try {
      // A lost response can hide a successful charge. This click only reads Stripe.
      if (unconfirmed) {
        const { paymentIntent } = await stripe.retrievePaymentIntent(unconfirmed);
        if (!paymentIntent) {
          setRefusal({ text: UNKNOWN_STATUS });
          return;
        }
        if (paymentIntent.status === "requires_payment_method" ||
            paymentIntent.status === "requires_action" ||
            paymentIntent.status === "requires_confirmation") {
          setUnconfirmed(null);
          setRefusal({ text: "Payment is incomplete. Review your card details and continue in this tab." });
          return;
        }
        window.location.assign(successUrl(paymentIntent.id));
        leaving = true;
        return;
      }

      const { error: submitError } = await elements.submit();
      if (submitError) {
        setRefusal({ text: submitError.message ?? "Please check your payment details." });
        return;
      }

      if (!token) {
        containerRef.current?.scrollIntoView({ block: "center" });
        setRefusal({ text: payRefusalSentence({ ok: false, reason: "bot" }), bot: true });
        return;
      }

      const idemKey = idemKeyFor(requestKey);
      if (!idemKey) {
        setRefusal({ text: "Allow site storage in this tab so we can safely retry a payment. Then try again here." });
        return;
      }

      tokenSent = true;
      const response = await fetch("/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKey,
          idemKey,
          botToken: token,
          expectedTotal: grandTotal,
        }),
      });
      const answer = (await response.json()) as PayResponse;
      if (!answer.ok) {
        // Already paid or still processing with a known payment: show that result.
        if ((answer.reason === "paid_already" || answer.reason === "processing") && answer.paymentId) {
          try {
            window.location.assign(successUrl(answer.paymentId));
            leaving = true;
          } catch {
            setStillProcessing(true);
            setRefusal({ text: "We couldn't open your payment result. It may already have gone through, so don't pay again. Contact support in the new tab." });
          }
          return;
        }
        if (answer.reason === "processing") {
          setStillProcessing(true);
          setRefusal({ text: PROCESSING_NOTICE });
          return;
        }
        setRefusal({ text: payRefusalSentence(answer), toBasket: startsFromBasket(answer), bot: answer.reason === "bot" });
        if (answer.reason === "total_changed" || answer.reason === "checkout_changed") router.refresh();
        return;
      }

      const returnUrl = `${window.location.origin}/checkout/success`;
      confirming = answer.clientSecret;
      const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: answer.clientSecret,
        confirmParams: {
          return_url: returnUrl,
          payment_method_data: {
            billing_details: {
              name: `${address.firstName} ${address.lastName}`,
              email,
              phone: address.phone,
              address: {
                line1: `${address.street} ${address.streetNumber}`,
                postal_code: address.postalCode,
                city: address.city,
                country: address.regionCode,
              },
            },
          },
        },
        redirect: "if_required",
      });
      if (confirmError) {
        if (confirmError.type === "api_connection_error" || confirmError.type === "api_error") {
          setUnconfirmed(confirming);
          setRefusal({ text: UNKNOWN_STATUS });
          return;
        }
        setRefusal({ text: confirmError.message ?? "A payment system error occurred. Please try again later." });
        return;
      }

      window.location.assign(successUrl(paymentIntent.id));
      leaving = true;
    } catch {
      if (confirming) {
        setUnconfirmed(confirming);
        setRefusal({ text: UNKNOWN_STATUS });
      } else {
        setRefusal({ text: "We couldn't reach checkout. Please try again in this tab." });
      }
    } finally {
      if (tokenSent) reset();
      if (!leaving) setIsLoading(false);
    }
  };

  const payButtonLabel = isLoading
    ? (
      <span className="flex items-center justify-center gap-2">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
        {unconfirmed ? "Checking payment status…" : "Processing…"}
      </span>
    )
    : `${isTestMode ? "Test payment" : "Pay"} · ${formatPrice(grandTotal)}`;

  const notice = refusal && (
    <div id="payment-refusal" role="alert" className="min-w-0 rounded border border-error-500/30 bg-error-500/10 px-3 py-2">
      <p className="type-caption text-error-500 min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]">
        {refusal.text}
        {refusal.toBasket && (
          <>
            {" "}
            <a href="/basket" className="underline">
              Open your basket
            </a>
          </>
        )}
        {unconfirmed && (
          <>
            {" "}
            <a href="/contact" target="_blank" rel="noopener noreferrer" className="underline">
              Contact support (new tab)
            </a>
          </>
        )}
      </p>
    </div>
  );

  return (
    <>
      <div className={`card-base space-y-6 ${recovering ? "pb-6" : "pb-28"} lg-touch:pb-6 lg-desktop:pb-6`}>
        <PaymentElement options={cardOnly} onLoadError={() => setRefusal({ text: CARD_FORM_BLOCKED })} />
        <div ref={containerRef} className="flex justify-center" />
        {/* Security trust signal — positioned at peak anxiety point, just above Pay button */}
        <div className="flex items-center justify-center gap-1.5 type-caption text-text-caption">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-success-500">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
          Secure payment encrypted by Stripe
        </div>
        {/* Single action wrapper: recovery notice plus the one support link or button. Mobile sticky bar shows only when not recovering. */}
        <div ref={actionRef} className="min-w-0 space-y-3">
          {notice}
          {stillProcessing ? (
            <a href="/contact" target="_blank" rel="noopener noreferrer" className={`btn-cart-large w-full justify-center py-4 min-w-0 ${recovering ? "" : "hidden lg-touch:block lg-desktop:block"}`}>
              Contact support (new tab)
            </a>
          ) : (
            <button
              onClick={handlePay}
              disabled={isLoading || !stripe || !elements}
              aria-busy={isLoading}
              aria-describedby={refusal ? "payment-refusal" : undefined}
              className={`btn-cart-large w-full justify-center py-4 min-w-0 ${recovering ? "" : "hidden lg-touch:block lg-desktop:block"}`}
            >
              {unconfirmed && !isLoading ? "Check payment status" : payButtonLabel}
            </button>
          )}
        </div>
        <div className="flex items-center justify-center gap-2 type-caption text-text-secondary pt-2">
          <span className="font-medium">Visa</span>
          <span>·</span>
          <span className="font-medium">Mastercard</span>
        </div>
      </div>

      {/* Mobile sticky Pay bar */}
      {!recovering && (
        <div
          className="lg-touch:hidden lg-desktop:hidden fixed bottom-0 left-0 w-full z-50 bg-brand-700 border-t border-border-secondary px-4 py-3"
          style={{ boxShadow: "0 -4px 16px rgba(0,0,0,0.3)" }}
        >
          <button
            onClick={handlePay}
            disabled={isLoading || !stripe || !elements}
            aria-busy={isLoading}
            className="btn-cart-large w-full justify-center py-4"
          >
            {payButtonLabel}
          </button>
        </div>
      )}
    </>
  );
}

export default function PaymentForm(props: PaymentFormProps) {
  return (
    <div className="space-y-6">
      {isTestMode && (
        <aside className="card-base space-y-2" aria-label="Stripe test payment">
          <p className="font-semibold">Test checkout · No real charge</p>
          <p>Use this Stripe test card. Never enter your own card details.</p>
          <p className="select-all font-mono">4242 4242 4242 4242</p>
          <p>Enter any future expiry date and any three digits for the CVC.</p>
        </aside>
      )}
      <Elements
        stripe={getStripePromise()}
        options={{
          mode: "payment",
          amount: props.grandTotal,
          currency: "pln",
          paymentMethodTypes: ["card"],
          appearance: stripeAppearance,
        }}
      >
        <PaymentFormInner {...props} />
      </Elements>
    </div>
  );
}
