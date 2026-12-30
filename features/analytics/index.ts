// Client door: the only entry other slices and routes use for this slice's client-safe code. Explicit named re-exports only.
export { VisitCounter } from "@/features/analytics/ui/VisitCounter";
export { CountOnce } from "@/features/analytics/ui/CountOnce";
export { sendVisit } from "@/features/analytics/state/sendVisit";
export type { VisitReport, AnalyticsReport } from "@/features/analytics/core/types/analyticsTypes";
