import type { Fact, VisitReport } from "@/features/analytics/core/types/analyticsTypes";
import { visitSource } from "@/features/analytics/core/rules/visitSource";
import { NOT_KNOWN } from "@/features/analytics/core/definitions/analyticsDefinitions";

// Returns null for anything it does not fully understand. Keeps only the fields of each report type.
export function readVisit(body: string): VisitReport | null {
  if (body.length > 2000) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;

  const fields = parsed as Record<string, unknown>;
  switch (fields.did) {
    case "page": {
      const path = fields.path;
      const referrer = fields.referrer;
      const source = fields.source;
      if (typeof path !== "string" || !path.startsWith("/") || path.length > 500) return null;
      return {
        did: "page",
        path,
        referrer: typeof referrer === "string" && referrer.length <= 1000 ? referrer : "",
        source: typeof source === "string" && source.length <= 100 ? source : "",
      };
    }
    case "basket": {
      const productId = fields.productId;
      if (typeof productId !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(productId)) return null;
      return { did: "basket", productId };
    }
    case "missed_search": {
      const raw = fields.words;
      if (typeof raw !== "string") return null;
      const words = raw.trim().replace(/\s+/g, " ").toLowerCase();
      if (words.length < 2 || words.includes("@")) return null;
      // Looks like a phone number or an e-mail: dropped.
      if (/\d{7}/.test(words.replace(/[\s().+-]/g, ""))) return null;
      return { did: "missed_search", words: words.slice(0, 60) };
    }
    case "paid": {
      const orderId = fields.orderId;
      if (
        typeof orderId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(orderId)
      ) {
        return null;
      }
      return { did: "paid", orderId };
    }
    default:
      return null;
  }
}

export function factsOf(report: Exclude<VisitReport, { did: "paid" }>, host: string): Fact[] {
  switch (report.did) {
    case "page": {
      // Nobody finds the shop through its checkout: a day that starts there comes back from a bank or a payment page.
      const source = report.path.startsWith("/checkout/") ? NOT_KNOWN : visitSource(report.referrer, report.source, host);
      const facts: Fact[] = [{ did: "visit", what: source }];
      const productId = /^\/product\/([^/]+)\/?$/.exec(report.path)?.[1];
      if (productId !== undefined) {
        try {
          facts.push({ did: "product", what: decodeURIComponent(productId).slice(0, 200) });
        } catch {
          // A name that does not decode is not counted.
        }
      }
      if (report.path === "/checkout/address") facts.push({ did: "checkout", what: "" });
      return facts;
    }
    case "basket":
      return [{ did: "basket", what: report.productId }];
    case "missed_search":
      return [{ did: "missed_search", what: report.words }];
  }
}
