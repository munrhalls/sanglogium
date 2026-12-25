"use client";

import { useEffect } from "react";
import type { VisitReport } from "@/features/analytics/core/types/analyticsTypes";
import { sendVisit } from "@/features/analytics/state/sendVisit";

// For server-rendered places that have something to report, such as a search that found nothing.
export function CountOnce({ report }: { report: VisitReport }) {
  const sent = JSON.stringify(report);
  useEffect(() => {
    sendVisit(JSON.parse(sent));
  }, [sent]);
  return null;
}
