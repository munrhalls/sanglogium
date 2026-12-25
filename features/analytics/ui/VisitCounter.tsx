"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { sendVisit } from "@/features/analytics/state/sendVisit";

// Reports each page a shopper opens; renders nothing.
export function VisitCounter() {
  const path = usePathname();
  useEffect(() => {
    sendVisit({
      did: "page",
      path: window.location.pathname,
      referrer: document.referrer,
      source: new URLSearchParams(window.location.search).get("utm_source") ?? "",
    });
  }, [path]);
  return null;
}
