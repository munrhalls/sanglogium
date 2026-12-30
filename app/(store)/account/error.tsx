"use client";

import { ErrorPanel } from "@/platform/design/ui/ErrorPanel";

export default function AccountError() {
  return <ErrorPanel message="This part of your account could not be loaded. Please try again in a moment." />;
}
