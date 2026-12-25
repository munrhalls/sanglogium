import type { VisitReport } from "@/features/analytics/core/types/analyticsTypes";

const NOT_COUNTED_HERE = "sl-not-counted";

// One small report to the shop's own server. It never throws and nobody waits for it.
export function sendVisit(report: VisitReport): void {
  try {
    if (localStorage.getItem(NOT_COUNTED_HERE)) return;
  } catch {
    // Storage is blocked: count as usual.
  }
  const body = JSON.stringify(report);
  try {
    if (navigator.sendBeacon("/api/visits", body)) return;
  } catch {
    // No beacon here: use fetch.
  }
  void fetch("/api/visits", { method: "POST", body, keepalive: true }).catch(() => {});
}

// The owner's own clicks would drown a small shop's numbers.
export function stopCountingHere(): void {
  try {
    localStorage.setItem(NOT_COUNTED_HERE, "1");
  } catch {
    // Storage is blocked: this browser stays counted.
  }
}
