"use client";

import { ErrorPanel } from "@/platform/design/ui/ErrorPanel";

export default function AccountError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorPanel message="This part of your account could not be loaded. Please try again in a moment." onRetry={reset} />;
}
