import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSignInFacts } from "@/features/auth/server";
import type { PaidOrder } from "@/features/checkout";
import { analyticsReport } from "@/features/analytics/server";
import type { AnalyticsReport } from "@/features/analytics";
import {
  buyers,
  confirmPayment,
  markEmailed,
  markSent,
  ordersById,
  ordersForPayments,
  paidOrders,
  setShelf as setCheckoutShelf,
  shelf,
  undoSent as undoCheckoutSent,
} from "@/features/checkout/server";
import { readStockCounts } from "@/features/products/server";
import { ownerList } from "@/platform/utils/ownerList";
import { findOrderedPaymentIds } from "./adapters/sanity/findOrderedPaymentIds";
import { listSucceededPayments } from "./adapters/stripe/listSucceededPayments";
import { orderSentEmail } from "./adapters/resend/orderSentEmail";
import { sendOrder as sendOrderCommand } from "./commands/sendOrder";
import type { AdminLedgers, OrderBook, StockBook } from "./core/ports";
import { doorFault } from "./core/rules/doorFault";
import type { DoorFault, PaymentWithoutOrder, StockRow } from "./core/types/adminTypes";
import { findOrders as findOrdersQuery } from "./queries/findOrders";
import { getPaymentsWithoutOrder as getPaymentsWithoutOrderQuery } from "./queries/getPaymentsWithoutOrder";
import { getStock as getStockQuery } from "./queries/getStock";

const ledgers: AdminLedgers = { listSucceededPayments, findOrderedPaymentIds, ordersForPayments, confirmPayment };
const orderBook: OrderBook = { buyers, ordersById, markSent, markEmailed, emailBuyer: orderSentEmail };
const stockBook: StockBook = { products: readStockCounts, shelf };

// Null: the owner. Anyone else: the one thing the closed door may tell them.
export const getDoorFault = cache(
  async (): Promise<DoorFault | null> =>
    doorFault(await getSignInFacts(), ownerList(process.env.OWNER_EMAILS), Date.now())
);

// Anyone but the owner gets "page not found" and no data. Every reader and change below asks this first.
export const requireOwner = cache(async (): Promise<void> => {
  if (await getDoorFault()) notFound();
});

// Null: Stripe, Sanity or the database did not answer, so nothing is known about payments just now.
export const getPaymentsWithoutOrder = async (): Promise<PaymentWithoutOrder[] | null> => {
  await requireOwner();
  return getPaymentsWithoutOrderQuery(ledgers, Date.now()).catch(() => null);
};

// Every order still to send, and those paid, sent or refunded in the last 30 days.
export const getOrders = async (): Promise<PaidOrder[]> => {
  await requireOwner();
  return paidOrders(Date.now() - 30 * 24 * 60 * 60 * 1000);
};

// null: the sales could not be read.
export const getAnalyticsReport = async (): Promise<AnalyticsReport | null> => {
  await requireOwner();
  return analyticsReport();
};

export const findOrders = async (query: string): Promise<PaidOrder[]> => {
  await requireOwner();
  return findOrdersQuery(orderBook, query);
};

export const sendOrder = async (orderId: string, tracking: string) => {
  await requireOwner();
  return sendOrderCommand(orderBook, orderId, tracking);
};

export const undoSent = async (orderId: string): Promise<boolean> => {
  await requireOwner();
  return undoCheckoutSent(orderId);
};

// Null: the products' names (Sanity) or their counts (the database) did not load.
export const getStock = async (): Promise<StockRow[] | null> => {
  await requireOwner();
  return getStockQuery(stockBook).catch(() => null);
};

export const setShelf = async (offerId: string, seen: number, count: number) => {
  await requireOwner();
  return setCheckoutShelf(offerId, seen, count);
};
