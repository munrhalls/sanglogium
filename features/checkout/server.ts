import 'server-only';
// Server-only entry: checkout session, payments, order placement and the step pages' data. Never import from client components or Node .mjs scripts.
import { getCheckoutSession } from './adapters/iron-session/checkoutSession';
import { fetchShippingOptions } from '@/features/shipping/server';
import { fetchOrderByPaymentIntentId } from './adapters/sanity/fetchOrderByPaymentIntentId';
import { createOrderFromPayment } from '@/features/order/server';
import { getPaymentProducts } from './adapters/sanity/getPaymentProducts';
import { getProductsByIds } from './adapters/sanity/getProductsByIds';
import { getProductUnitAmountsByIds } from './adapters/sanity/getProductUnitAmountsByIds';
import { sendOrderConfirmationEmail } from './adapters/resend/orderConfirmationEmail';
import { sendOwnerNotice } from './adapters/resend/ownerNoticeEmail';
import { retrievePayment, updatePaymentAmount, createPayment, listPayments } from './adapters/stripe/client';
import { parseWebhookEvent } from './adapters/stripe/webhooks';
import { getAddressPageData as getAddressPageDataQuery } from './queries/getAddressPageData';
import { getShippingPageData as getShippingPageDataQuery } from './queries/getShippingPageData';
import { getPaymentPageData as getPaymentPageDataQuery } from './queries/getPaymentPageData';
import { getSuccessPageResult as getSuccessPageResultQuery } from './queries/getSuccessPageResult';
import { createPaymentIntent as createPaymentIntentCmd } from './commands/createPaymentIntent';
import { handlePaymentReturn as handlePaymentReturnCmd } from './commands/handlePaymentReturn';
import { handlePaymentWebhook as handlePaymentWebhookCmd } from './commands/handlePaymentWebhook';
import { sweepPaidPayments as sweepPaidPaymentsCmd } from './commands/sweepPaidPayments';
import type {
  Orders,
  CheckoutCatalog,
  ShippingRates,
  CheckoutSessions,
  Payments,
  OrderEmails,
} from './core/ports';
// New checkout (docs/features/checkout/design.md).
import { createClient, type Client } from '@libsql/client/web';
import { setStockCounts, readStockCounts } from '@/features/products/server';
import { createStore } from './adapters/turso/store';
import { createBank } from './adapters/stripe/bank';
import { createBotCheck } from './adapters/turnstile/botCheck';
import { catalog } from './adapters/sanity/catalog';
import { checkoutPay as checkoutPayCmd } from './commands/checkoutPay';
import { handleStripeEvent } from './commands/handleStripeEvent';
import { sweepCheckout } from './commands/sweepCheckout';
import { withStockCounts } from './commands/withStockCounts';
import { getReceipt as getReceiptQuery } from './queries/getReceipt';
import type { Db, Ports } from './core/ports';
import type { StockCounts } from './core/types/checkoutTypes';

// Made on the first query, so a build needs no database settings.
let client: Client | undefined;
function database(): Client {
  client ??= createClient({ url: process.env.DATABASE_URL ?? '', authToken: process.env.TURSO_AUTH_TOKEN });
  return client;
}
const db: Db = {
  execute: (statement) => database().execute(statement),
  batch: (statements, mode) => database().batch(statements, mode),
};

const stockCounts: StockCounts = { set: setStockCounts, read: readStockCounts };

const ports: Ports = {
  store: withStockCounts({ stockCounts }, createStore(db)),
  bank: createBank(process.env.STRIPE_WEBHOOK_SECRET ?? ''),
  catalog,
  clock: { now: () => Date.now() },
};

const orders: Orders = {
  createOrderFromPayment,
  getOrderByPaymentIntentId: fetchOrderByPaymentIntentId,
};

const catalogue: CheckoutCatalog = {
  getPaymentProducts,
  getProductsByIds,
  getProductUnitAmountsByIds,
};

const shipping: ShippingRates = { fetchShippingOptions };


const sessions: CheckoutSessions = { getCheckoutSession };

const payments: Payments = { retrievePayment, parseWebhookEvent, updatePaymentAmount, createPayment, listPayments };

const emails: OrderEmails = { sendOrderConfirmationEmail, sendOwnerNotice };


export const getAddressPageData = () => getAddressPageDataQuery({ sessions });
export const getShippingPageData = () => getShippingPageDataQuery({ sessions, catalogue, shipping });
export const getPaymentPageData = () => getPaymentPageDataQuery({ sessions, catalogue });
export const getSuccessPageResult = (
  input: Parameters<typeof getSuccessPageResultQuery>[1]
) => getSuccessPageResultQuery({ sessions, orders, payments }, input);
export const createPaymentIntent = (
  input: Parameters<typeof createPaymentIntentCmd>[1]
) => createPaymentIntentCmd({ sessions, catalogue, payments }, input);
export const handlePaymentReturn = (
  input: Parameters<typeof handlePaymentReturnCmd>[1]
) => handlePaymentReturnCmd({ sessions, orders, payments, emails }, input);
export const handlePaymentWebhook = (
  input: Parameters<typeof handlePaymentWebhookCmd>[1]
) => handlePaymentWebhookCmd({ orders, payments, emails }, input);
export const sweepPaidPayments = (
  input: Parameters<typeof sweepPaidPaymentsCmd>[1]
) => sweepPaidPaymentsCmd({ orders, payments, emails }, input);

export const checkoutPay = (body: unknown, ip: string | null) =>
  checkoutPayCmd(
    {
      ...ports,
      botCheck: createBotCheck(process.env.TURNSTILE_SECRET_KEY ?? '', ip),
      sessions,
      ipSecret: process.env.CHECKOUT_SECRET ?? '',
    },
    { body, ip }
  );
export const checkoutStripeEvent = (rawBody: string, signature: string | null) =>
  handleStripeEvent(ports, rawBody, signature ?? '');
export const checkoutSweep = (authorization: string | null) =>
  sweepCheckout({ ...ports, cronSecret: process.env.CRON_SECRET ?? '', stockCounts }, authorization);
export const getReceipt = (paymentIntentId: string | undefined) =>
  getReceiptQuery({ sessions, bank: ports.bank, catalog }, paymentIntentId);

export { getCheckoutSession };
export { fetchOrderByPaymentIntentId as getOrderByPaymentIntentId };
export { default as PaymentConfirmedView } from './view/PaymentConfirmedView';
export { default as PaymentForm } from './ui/PaymentForm';
export { recordCheckoutTrace } from './commands/recordCheckoutTrace';
