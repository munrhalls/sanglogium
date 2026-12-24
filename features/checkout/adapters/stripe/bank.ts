import "server-only";
import Stripe from "stripe";
import { stripe } from "./client";
import type { Bank } from "@/features/checkout/core/ports";
import type { MoneyMove, Payment } from "@/features/checkout/core/types/order";

const cryptoProvider = Stripe.createSubtleCryptoProvider();

function bankError(kind: "unavailable" | "refused", cause: unknown): Error {
  const message = cause instanceof Error ? cause.message : String(cause);
  return Object.assign(new Error(message, { cause }), { kind });
}

// "unavailable": the outcome is unknown. "refused": Stripe said no.
async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const unknown =
      !(error instanceof Stripe.errors.StripeError) ||
      error instanceof Stripe.errors.StripeConnectionError ||
      error instanceof Stripe.errors.StripeAPIError ||
      error instanceof Stripe.errors.StripeRateLimitError;
    throw bankError(unknown ? "unavailable" : "refused", error);
  }
}

function toPayment(pi: Stripe.PaymentIntent): Payment {
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  return {
    id: pi.id,
    status: pi.status,
    amount: pi.amount,
    currency: pi.currency,
    clientSecret: pi.client_secret ?? "",
    metadata: pi.metadata ?? {},
    shipping: pi.shipping ? { name: pi.shipping.name ?? "", phone: pi.shipping.phone ?? "" } : null,
    receiptEmail: pi.receipt_email ?? null,
    charge: charge && charge.status === "succeeded" ? { id: charge.id, amount: charge.amount } : null,
    created: pi.created,
  };
}

function idOf(value: string | { id: string } | null | undefined): string {
  return typeof value === "string" ? value : (value?.id ?? "");
}

function refundMoves(paymentId: string, r: Stripe.Refund): MoneyMove[] {
  const move = { paymentId, stripeId: r.id, at: r.created };
  const moves: MoneyMove[] = [{ ...move, kind: "refund", amount: -r.amount }];
  if (r.status === "failed") moves.push({ ...move, kind: "refund_failed", amount: r.amount });
  return moves;
}

function disputeMoves(paymentId: string, d: Stripe.Dispute): MoneyMove[] {
  return d.balance_transactions.map((t) => ({
    paymentId,
    kind: "dispute",
    amount: t.amount,
    stripeId: t.id,
    at: t.created,
  }));
}

export function createBank(webhookSecret: string): Bank {
  return {
    createPayment: (p) =>
      call(async () =>
        toPayment(
          await stripe.paymentIntents.create(
            {
              amount: p.amount,
              currency: "pln",
              payment_method_types: ["card"],
              payment_method_options: { card: { request_three_d_secure: "any" } },
              metadata: p.metadata,
              shipping: {
                name: p.shipping.name,
                phone: p.shipping.phone,
                address: {
                  line1: `${p.shipping.address.street} ${p.shipping.address.streetNumber}`,
                  postal_code: p.shipping.address.postalCode,
                  city: p.shipping.address.city,
                  country: p.shipping.address.regionCode,
                },
              },
              receipt_email: p.receiptEmail,
            },
            { idempotencyKey: p.idempotencyKey }
          )
        )
      ),

    readPayment: (id) =>
      call(async () => toPayment(await stripe.paymentIntents.retrieve(id, { expand: ["latest_charge"] }))),

    cancelPayment: (id, idempotencyKey) =>
      call(async () => toPayment(await stripe.paymentIntents.cancel(id, {}, { idempotencyKey }))),

    moneyMoves: (paymentId) =>
      call(async () => {
        const moves: MoneyMove[] = [];
        for await (const r of stripe.refunds.list({ payment_intent: paymentId, limit: 100 })) {
          moves.push(...refundMoves(paymentId, r));
        }
        for await (const d of stripe.disputes.list({ payment_intent: paymentId, limit: 100 })) {
          moves.push(...disputeMoves(paymentId, d));
        }
        return moves;
      }),

    succeededSince: (epochSeconds) =>
      call(async () => {
        const payments: Payment[] = [];
        const list = stripe.paymentIntents.list({
          created: { gte: epochSeconds },
          limit: 100,
          expand: ["data.latest_charge"],
        });
        for await (const pi of list) {
          if (pi.status === "succeeded") payments.push(toPayment(pi));
        }
        return payments;
      }),

    moneyMovesSince: (epochSeconds) =>
      call(async () => {
        const moves: MoneyMove[] = [];
        const since = { created: { gte: epochSeconds }, limit: 100 };
        for await (const r of stripe.refunds.list(since)) {
          const paymentId = idOf(r.payment_intent);
          if (paymentId) moves.push(...refundMoves(paymentId, r));
        }
        for await (const d of stripe.disputes.list(since)) {
          const paymentId = idOf(d.payment_intent);
          if (paymentId) moves.push(...disputeMoves(paymentId, d));
        }
        return moves;
      }),

    async readEvent(rawBody, signature) {
      let event: Stripe.Event;
      try {
        event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret, undefined, cryptoProvider);
      } catch (error) {
        throw bankError("refused", error);
      }
      const object = event.data.object as { id?: string; payment_intent?: string | { id: string } | null };
      const type: string = event.type;
      let paymentId = "";
      if (type.startsWith("payment_intent.")) {
        paymentId = object.id ?? "";
      } else if (type === "charge.refunded" || type === "charge.refund.updated" || type.startsWith("charge.dispute.")) {
        paymentId = idOf(object.payment_intent);
      }
      return { type, paymentId };
    },
  };
}
