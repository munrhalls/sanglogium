"use client";

import { useState, useTransition } from "react";
import type { PaidOrder } from "@/features/checkout";
import { courierName, trackingUrl } from "@/features/shipping";
import { formatPrice } from "@/platform/utils/price";
import { markSentAction } from "@/features/admin/actions/markSentAction";
import { undoSentAction } from "@/features/admin/actions/undoSentAction";
import { moneyKept } from "@/features/admin/core/rules/groupOrders";
import { countryName, shopTime } from "@/features/admin/core/rules/shopText";
import type { Answer } from "@/features/admin/core/types/adminTypes";
import { ask, NO_ANSWER } from "@/features/admin/state/ask";
import { StripePaymentLink } from "./StripePaymentLink";

// Every address part is its own click-to-select piece, because the courier's form asks for them one by one.
export function OrderCard({ order, onAnswer }: { order: PaidOrder; onAnswer: (answer: Answer) => void }) {
  const [tracking, setTracking] = useState("");
  const [busy, startAsking] = useTransition();
  const { shipTo, sent } = order;
  const number = order.id.slice(0, 8);
  const courier = courierName(order.shipMethod);
  const parcelPage = sent && trackingUrl(order.shipMethod, sent.tracking);
  // A second press while the first is under way does nothing. The buttons are not `disabled` meanwhile: that drops the keyboard's place.
  const change = (action: () => Promise<Answer>) => {
    if (busy) return;
    startAsking(async () => onAnswer((await ask(action)) ?? NO_ANSWER));
  };

  return (
    <li className="card-base flex flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-card-title">
          Order <span className="select-all font-mono">{number}</span>
        </h3>
        <p className="text-sm text-text-secondary">
          Paid {shopTime(order.paidAt)} · {formatPrice(order.totalGrosz)}
        </p>
        {order.paymentId && <StripePaymentLink paymentId={order.paymentId} />}
      </div>

      {(order.refundedGrosz > 0 || order.disputedGrosz > 0) && (
        <p className="text-sm font-semibold text-warning-500">
          {order.refundedGrosz > 0 && `Refunded ${formatPrice(order.refundedGrosz)}. `}
          {order.disputedGrosz > 0 && `Disputed with the buyer's bank: ${formatPrice(order.disputedGrosz)}.`}
        </p>
      )}

      <div className="type-body grid gap-5 [overflow-wrap:anywhere] sm:grid-cols-2">
        <ul className="flex flex-col gap-1">
          {order.lines.map((line) => (
            <li key={line.offerId}>
              <strong>{line.qty} ×</strong> {line.title}
            </li>
          ))}
        </ul>
        <address className="not-italic">
          <span className="select-all">{order.name}</span>
          <br />
          <span className="select-all">{shipTo.street}</span> <span className="select-all">{shipTo.streetNumber}</span>
          <br />
          <span className="select-all">{shipTo.postalCode}</span> <span className="select-all">{shipTo.city}</span>, {countryName(shipTo.regionCode)}
          <br />
          <span className="select-all">{order.phone}</span>
          <br />
          <span className="select-all">{order.email}</span>
        </address>
      </div>

      {sent ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-secondary pt-4">
          <p className="type-body [overflow-wrap:anywhere]">
            Sent {shopTime(sent.at)}
            {courier && ` with ${courier}`}:{" "}
            {parcelPage ? (
              <a href={parcelPage} target="_blank" rel="noreferrer" className="underline">
                {sent.tracking} ↗
              </a>
            ) : (
              sent.tracking
            )}
            {!sent.emailed && (
              <span className="mt-1 block text-warning-500">Its buyer may not have been emailed this number. Write to them yourself, or undo it and mark it again.</span>
            )}
          </p>
          <button type="button" aria-disabled={busy} onClick={() => change(() => undoSentAction(order.id))} className="btn-secondary px-4 py-2 aria-disabled:opacity-40">
            Undo<span className="sr-only"> sending order {number}</span>
          </button>
        </div>
      ) : moneyKept(order) > 0 ? (
        <form action={() => change(() => markSentAction(order.id, tracking))} className="flex flex-wrap items-end gap-3 border-t border-border-secondary pt-4">
          <label className="flex min-w-0 grow basis-64 flex-col gap-1 text-sm text-text-secondary">
            <span>
              Tracking number, sent with {courier ? `${courier} (${order.shipMethod})` : order.shipMethod}
              <span className="sr-only">, order {number}</span>
            </span>
            <input
              value={tracking}
              onChange={(event) => setTracking(event.target.value)}
              required
              maxLength={60}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="input-field"
            />
          </label>
          <button type="submit" aria-disabled={busy} className="btn-primary px-6 py-3 aria-disabled:opacity-40">
            {busy ? "Saving…" : "Mark as sent"}
            <span className="sr-only"> order {number}</span>
          </button>
        </form>
      ) : (
        <p className="type-body border-t border-border-secondary pt-4 text-warning-500">
          {order.disputedGrosz > 0
            ? "The buyer's bank took the money back. Do not send it yet: if the bank decides for you, it is to send again. Until then leave its units out of your stock count."
            : "All its money went back. Do not send it. Its units are not for sale again by themselves: if they are on the shelf, count them on the Stock page."}
        </p>
      )}
    </li>
  );
}
