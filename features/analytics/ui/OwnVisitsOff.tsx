"use client";

import { useEffect } from "react";
import { stopCountingHere } from "@/features/analytics/state/sendVisit";

// Only the owner sees the page that holds this, so only the owner's browser stops being counted.
export function OwnVisitsOff() {
  useEffect(() => {
    stopCountingHere();
  }, []);
  return null;
}
