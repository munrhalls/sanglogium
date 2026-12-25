import type { Fact, ProductName, SalesFacts, VisitFacts } from "@/features/analytics/core/types/analyticsTypes";

export type Statement = { sql: string; args: (string | number | null)[] };
// The part of @libsql/client the adapters use; rows are read by column name.
export type Db = {
  batch(statements: Statement[], mode: "read" | "write"): Promise<{ rows: Record<string, unknown>[] }[]>;
};

export type VisitStore = {
  add(day: string, visitor: string, facts: Fact[], forgetBefore: string): Promise<void>;
  addOrderSource(orderId: string, day: string, visitor: string): Promise<void>;
  read(today: string): Promise<VisitFacts>;
};
export type SalesReader = { read(sinceMs: number): Promise<SalesFacts> };
export type ProductNames = { bySlug(slugs: string[]): Promise<ProductName[]> };
export type Clock = { now(): number }; // epoch ms

export type VisitPorts = {
  visits: VisitStore;
  clock: Clock;
  limit: { allow(address: string): boolean };
  secret: string;
  databaseUrl: string;
};
export type VisitRequest = { body: string; ip: string | null; userAgent: string | null; host: string | null };
export type ReportPorts = { visits: VisitStore; sales: SalesReader; products: ProductNames; clock: Clock };
