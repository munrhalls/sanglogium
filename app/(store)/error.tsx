"use client";

import { useEffect } from "react";
import { ErrorPanel } from "@/platform/design/ui/ErrorPanel";

export default function StoreError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Store page error:", error);
  }, [error]);

  return <ErrorPanel message="This page could not load." />;
}
