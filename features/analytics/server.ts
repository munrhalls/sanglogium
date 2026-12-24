import "server-only";
// Server-only entry: counting a visit, the owner's report and its view. Never import from client components or Node .mjs scripts.
import { createClient, type Client } from "@libsql/client/web";
import { createVisitorLimit } from "@/platform/utils/visitorLimit";
import { createVisitStore } from "./adapters/turso/visitStore";
import { createSalesReader } from "./adapters/turso/salesReader";
import { productNames } from "./adapters/sanity/productNames";
import { recordVisit as recordVisitCmd } from "./commands/recordVisit";
import { getReport } from "./queries/getReport";
import { REPORTS_PER_MINUTE } from "./core/definitions/analyticsDefinitions";
import type { Db, VisitRequest } from "./core/ports";
import type { AnalyticsReport } from "./core/types/analyticsTypes";

// Made on the first query, so a build needs no database settings.
let client: Client | undefined;
const db: Db = {
  batch(statements, mode) {
    client ??= createClient({ url: process.env.DATABASE_URL ?? "", authToken: process.env.TURSO_AUTH_TOKEN });
    return client.batch(statements, mode);
  },
};

const visits = createVisitStore(db);
const sales = createSalesReader(db);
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

export { default as AnalyticsView } from "./view/AnalyticsView";
