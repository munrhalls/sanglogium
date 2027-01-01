import { createClient } from "@libsql/client/web";
import type { Db } from "@/features/analytics/core/ports";

// Every call gets a client of its own. One kept between requests lets twenty calls through and queues the rest,
// and Cloudflare ends a request that waits for another visitor's request.
export const database: Db = {
  batch: (statements, mode) =>
    createClient({ url: process.env.DATABASE_URL ?? "", authToken: process.env.TURSO_AUTH_TOKEN }).batch(statements, mode),
};
