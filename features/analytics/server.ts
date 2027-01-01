import "server-only";
// Server-only entry: counting a visit, the owner's report and its view. Never import from client components or Node .mjs scripts.
import { createVisitorLimit } from "@/platform/utils/visitorLimit";
import { database } from "./adapters/turso/database";
import { createVisitStore } from "./adapters/turso/visitStore";
import { createSalesReader } from "./adapters/turso/salesReader";
import { productNames } from "./adapters/sanity/productNames";
import { recordVisit as recordVisitCmd } from "./commands/recordVisit";
import { getReport } from "./queries/getReport";
import { buildReport } from "./core/rules/buildReport";
import { demoFacts } from "./core/definitions/demoFacts";
import { REPORTS_PER_MINUTE } from "./core/definitions/analyticsDefinitions";
import type { VisitRequest } from "./core/ports";
import type { AnalyticsReport } from "./core/types/analyticsTypes";

const visits = createVisitStore(database);
const sales = createSalesReader(database);
const clock = { now: () => Date.now() };
const limit = createVisitorLimit(REPORTS_PER_MINUTE);

export const recordVisit = (request: VisitRequest): Promise<void> =>
  recordVisitCmd(
    { visits, clock, limit, secret: process.env.CHECKOUT_SECRET ?? "", databaseUrl: process.env.DATABASE_URL ?? "" },
    request
  );

// The admin door checks the owner before it calls this (features/admin/server.ts).
export const analyticsReport = (): Promise<AnalyticsReport | null> =>
  getReport({ visits, sales, products: productNames, clock });

// The public demo: the real report over made-up facts. Reads nothing.
export const demoReport = (): AnalyticsReport => buildReport(demoFacts(clock.now()));

export { default as AnalyticsView } from "./view/AnalyticsView";
