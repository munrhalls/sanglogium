import type { Db, Statement, VisitStore } from "@/features/analytics/core/ports";
import type { FactKind, People, VisitFacts } from "@/features/analytics/core/types/analyticsTypes";
import { KEEP_DAYS, PERIODS, ROWS_SHOWN } from "@/features/analytics/core/definitions/analyticsDefinitions";
import { addDays } from "@/features/analytics/core/rules/shopDay";

// Top rows per period, per thing done, in the order the statements are read.
const TOP_LIMITS: [FactKind, number][] = [
  ["visit", 500],
  ["product", 200],
  ["basket", 200],
  ["missed_search", ROWS_SHOWN],
];

export function createVisitStore(db: Db): VisitStore {
  return {
    async add(day, visitor, facts, forgetBefore) {
      const statements: Statement[] = [
        {
          sql: "delete from visits where did in ('visit', 'product', 'basket', 'checkout', 'missed_search') and day < ?",
          args: [forgetBefore],
        },
        ...facts.map((f) => ({
          sql: "insert into visits (did, day, what, visitor) values (?, ?, ?, ?) on conflict do nothing",
          args: [f.did, day, f.what, visitor],
        })),
      ];
      await db.batch(statements, "write");
    },

    async addOrderSource(orderId, day, visitor) {
      // An order that does not exist, or a buyer never seen today, writes nothing.
      await db.batch(
        [
          {
            sql: "insert into order_sources (order_id, source) select o.id, v.what from orders o join visits v on v.did = 'visit' and v.day = ? and v.visitor = ? where o.id = ? on conflict do nothing",
            args: [day, visitor, orderId],
          },
        ],
        "write",
      );
    },

    async read(today) {
      const statements: Statement[] = [
        // Every day still kept: a quiet day must not look like the first one counted.
        {
          sql: "select did, day, count(distinct visitor) as people from visits where did in ('visit', 'product', 'basket', 'checkout') and day >= ? group by did, day",
          args: [addDays(today, -KEEP_DAYS)],
        },
        { sql: "select order_id, source from order_sources", args: [] },
      ];
      for (const n of PERIODS) {
        for (const [did, limit] of TOP_LIMITS) {
          statements.push({
            sql: "select what, count(*) as people from visits where did = ? and day between ? and ? group by what order by people desc, what limit ?",
            args: [did, addDays(today, 1 - n), today, limit],
          });
        }
      }

      const results = await db.batch(statements, "read");

      const perDay = results[0].rows.map((row) => ({
        did: String(row.did) as FactKind,
        day: String(row.day),
        people: Number(row.people),
      }));
      const orderSources = results[1].rows.map((row) => ({
        orderId: String(row.order_id),
        source: String(row.source),
      }));
      const tops: VisitFacts["tops"] = PERIODS.map((days, i) => {
        const people = (j: number): People[] =>
          results[2 + i * TOP_LIMITS.length + j].rows.map((row) => ({
            what: String(row.what),
            people: Number(row.people),
          }));
        return {
          days,
          sources: people(0),
          products: people(1),
          baskets: people(2),
          missedSearches: people(3),
        };
      });

      return { perDay, orderSources, tops };
    },
  };
}
