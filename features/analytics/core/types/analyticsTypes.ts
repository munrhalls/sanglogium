// What a shopper's browser reports to POST /api/visits.
export type VisitReport =
  | { did: "page"; path: string; referrer: string; source: string } // source: the link's utm_source, or ""
  | { did: "basket"; productId: string }
  | { did: "missed_search"; words: string }
  | { did: "paid"; orderId: string };

// One thing one person did on one day, as kept in the visits table.
export type FactKind = "visit" | "product" | "basket" | "checkout" | "missed_search";
export type Fact = { did: FactKind; what: string };

export type PeriodDays = 7 | 30 | 90;

// Read from the checkout's tables.
export type SoldLine = { productId: string; title: string; unitGrosz: number; qty: number };
export type SalesFacts = {
  orders: { id: string; paidAt: number; totalGrosz: number; lines: SoldLine[] }[]; // paidAt: epoch ms
  moneyBack: { orderId: string; at: number; grosz: number }[]; // below zero: went back to the buyer; above: came back to the shop
  left: { productId: string; units: number }[]; // units free to sell now
};

// Read from the visits tables.
export type People = { what: string; people: number };
export type VisitFacts = {
  perDay: { did: FactKind; day: string; people: number }[];
  orderSources: { orderId: string; source: string }[];
  tops: { days: PeriodDays; sources: People[]; products: People[]; baskets: People[]; missedSearches: People[] }[];
};
export type ProductName = { id: string; slug: string; name: string };

// What the owner sees.
export type DayNumbers = { day: string; salesGrosz: number; orders: number; visitors: number };
export type Step = { did: "visit" | "product" | "basket" | "checkout" | "paid"; people: number };
export type SourceRow = { source: string; visitors: number; orders: number; salesGrosz: number };
export type SoldRow = { productId: string; title: string; units: number; grosz: number; left: number | null };
export type LookedRow = { slug: string; name: string; people: number; baskets: number; left: number | null };
export type VisitNumbers = {
  visitors: number;
  steps: Step[];
  sources: SourceRow[];
  looked: LookedRow[] | null; // null: the product names could not be read
  missedSearches: People[];
};
export type PeriodReport = {
  days: PeriodDays;
  salesGrosz: number;
  refundedGrosz: number;
  orders: number;
  averageOrderGrosz: number | null; // null: no orders
  before: { salesGrosz: number; orders: number; visitors: number | null }; // visitors null: not all of those days were counted
  perDay: DayNumbers[]; // oldest first, today last
  sold: SoldRow[];
  visits: VisitNumbers | null; // null: visits could not be read
};
export type AnalyticsReport = {
  today: DayNumbers;
  yesterday: DayNumbers;
  countingSince: string | null; // the first day with a visitor
  periods: PeriodReport[];
};
