import 'server-only';
// Server-only entry: checkout session, payments, order placement and the step pages' data. Never import from client components or Node .mjs scripts.
// Design: docs/features/checkout/design.md.
import { createClient } from '@libsql/client/web';
import { setStockCounts, readStockCounts, readStockRevisions } from '@/features/products/server';
import { fetchShippingOptions } from '@/features/shipping/server';
import { getCheckoutSession } from './adapters/iron-session/checkoutSession';
import { getPaymentProducts } from './adapters/sanity/getPaymentProducts';
import { getProductsByIds } from './adapters/sanity/getProductsByIds';
import { catalog } from './adapters/sanity/catalog';
import { orderPaidEmail } from './adapters/resend/orderPaidEmail';
import { createStore } from './adapters/turso/store';
import { createBank } from './adapters/stripe/bank';
import { stripe } from './adapters/stripe/client';
import { createBotCheck } from './adapters/turnstile/botCheck';
import { getAddressPageData as getAddressPageDataQuery } from './queries/getAddressPageData';
import { getShippingPageData as getShippingPageDataQuery } from './queries/getShippingPageData';
import { getShippingRates as getShippingRatesQuery } from './queries/getShippingRates';
import { getPaymentPageData as getPaymentPageDataQuery } from './queries/getPaymentPageData';
import { getReceipt as getReceiptQuery } from './queries/getReceipt';
import { checkoutPay as checkoutPayCmd } from './commands/checkoutPay';
import { handleStripeEvent } from './commands/handleStripeEvent';
import { sweepCheckout } from './commands/sweepCheckout';
import { syncOrder } from './commands/syncOrder';
import { withPaidEmail } from './commands/withPaidEmail';
import { withStockCounts } from './commands/withStockCounts';
import type { CheckoutCatalog, CheckoutSessions, Db, Ports, ShippingRates } from './core/ports';
import type { CheckoutSession, StockCounts } from './core/types/checkoutTypes';

// Every call gets a client of its own. One kept between requests lets twenty calls through and queues the rest,
// and Cloudflare ends a request that waits for another visitor's request. Made at the call, so a build needs no settings.
const database = () => createClient({ url: process.env.DATABASE_URL ?? '', authToken: process.env.TURSO_AUTH_TOKEN });
const db: Db = {
  execute: (statement) => database().execute(statement),
  batch: (statements, mode) => database().batch(statements, mode),
};

const stockCounts: StockCounts = { set: setStockCounts, read: readStockCounts, revisions: readStockRevisions };

const ports: Ports = {
  store: withPaidEmail(orderPaidEmail, withStockCounts({ stockCounts }, createStore(db))),
  bank: createBank(stripe, process.env.STRIPE_WEBHOOK_SECRET ?? ''),
  catalog,
  clock: { now: () => Date.now() },
};

const catalogue: CheckoutCatalog = { getPaymentProducts, getProductsByIds };

const shipping: ShippingRates = { fetchShippingOptions };

const sessions: CheckoutSessions = { getCheckoutSession };

export const getAddressPageData = () => getAddressPageDataQuery({ sessions });
export const getShippingPageData = () => getShippingPageDataQuery({ sessions, catalogue, shipping });
export const getPaymentPageData = () => getPaymentPageDataQuery({ sessions, catalogue, catalog, store: ports.store });
export const getShippingRates = (input: { basket: CheckoutSession['basket']; address: NonNullable<CheckoutSession['address']> }) =>
  getShippingRatesQuery({ catalogue, shipping }, input);

// For the owner page (admin slice). The store's writes keep the storefront counts.
export const ordersForPayments = (ids: string[]) => ports.store.orderSummariesByPi(ids);
export const paidOrders = (sinceMs: number) => ports.store.paidOrders(sinceMs);
export const ordersById = (ids: string[]) => ports.store.ordersById(ids);
export const buyers = () => ports.store.buyers();
export const markSent = (orderId: string, tracking: string) => ports.store.markSent(orderId, tracking, ports.clock.now());
export const markEmailed = (orderId: string, tracking: string) => ports.store.markEmailed(orderId, tracking);
export const undoSent = (orderId: string) => ports.store.undoSent(orderId);
export const shelf = () => ports.store.shelf();
export const setShelf = (offerId: string, seen: number, count: number) => ports.store.setShelf(offerId, seen, count);
export const confirmPayment = (paymentId: string) => syncOrder(ports, paymentId);

// For the account pages (account slice) and a confirmed change of email or an account deletion (auth slice).
export const ordersOf = (email: string) => ports.store.ordersOf(email);
export const hasUnsent = (email: string) => ports.store.hasUnsent(email);
export const moveOrders = (from: string, to: string) => ports.store.moveOrders(from, to);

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
export { default as PaymentConfirmedView } from './view/PaymentConfirmedView';
export { default as PaymentForm } from './ui/PaymentForm';
