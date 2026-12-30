import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSignInFacts } from "@/features/auth/server";
import { ordersForPayments, paidOrders, addUnits as addCheckoutUnits } from "@/features/checkout/server";
import type { PaidOrder } from "@/features/checkout";
import { analyticsReport } from "@/features/analytics/server";
import type { AnalyticsReport } from "@/features/analytics";
import { ownerList } from "@/platform/utils/ownerList";
import { isOwner } from "./core/rules/isOwner";
import type { AdminLedgers } from "./core/ports";
import type { PaymentWithoutOrder } from "./core/types/adminTypes";
import { getPaymentsWithoutOrder as getPaymentsWithoutOrderQuery } from "./queries/getPaymentsWithoutOrder";
import { listSucceededPayments } from "./adapters/stripe/listSucceededPayments";
import { findOrderedPaymentIds } from "./adapters/sanity/findOrderedPaymentIds";

const ledgers: AdminLedgers = { listSucceededPayments, findOrderedPaymentIds, ordersForPayments };

// Anyone but the owner gets "page not found": no page, no data, no hint.
export const requireOwner = cache(async (): Promise<void> => {
  const facts = await getSignInFacts();
  if (!isOwner(facts, ownerList(process.env.OWNER_EMAILS), Date.now())) notFound();
});

export const getPaymentsWithoutOrder = async (): Promise<PaymentWithoutOrder[]> => {
  await requireOwner();
  return getPaymentsWithoutOrderQuery(ledgers, Date.now());
};

export const getPaidOrders = async (): Promise<PaidOrder[]> => {
  await requireOwner();
  return paidOrders(Date.now() - 30 * 24 * 60 * 60 * 1000);
};

// null: the sales could not be read.
export const getAnalyticsReport = async (): Promise<AnalyticsReport | null> => {
  await requireOwner();
  return analyticsReport();
};

// Returns the offer's free units after the change.
export const addUnits = async (offerId: string, n: number): Promise<number> => {
  await requireOwner();
  return addCheckoutUnits(offerId, n);
};
