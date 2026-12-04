import "server-only";
import Stripe from 'stripe'
import { stripe, toPaymentSnapshot } from './client'
import type { PaymentEvent } from '@/features/checkout/core/types/checkoutTypes'

const cryptoProvider = Stripe.createSubtleCryptoProvider()

export async function parseWebhookEvent(
  rawBody: string,
  signature: string,
  secret: string
): Promise<PaymentEvent> {
  const event = await stripe.webhooks.constructEventAsync(rawBody, signature, secret, undefined, cryptoProvider)
  const kind =
    event.type === 'payment_intent.succeeded'
      ? 'succeeded'
      : event.type === 'payment_intent.payment_failed'
        ? 'failed'
        : event.type === 'payment_intent.canceled'
          ? 'canceled'
          : 'other'
  const payment = event.type.startsWith('payment_intent.')
    ? toPaymentSnapshot(event.data.object as Stripe.PaymentIntent)
    : null
  return { id: event.id, rawType: event.type, kind, payment }
}
