"use client";

import { cn } from "@/platform/utils/tailwind";

/** The first Tab stop, seen only while it has the focus: it jumps over the header. */
export default function SkipLink() {
  return (
    <a
      href="#main"
      // Moves the focus only: following "#main" would add a history entry that Next cannot go Back to.
      onClick={(event) => {
        event.preventDefault();
        document.getElementById("main")?.focus({ preventScroll: true });
      }}
      className={cn(
        "sr-only focus:not-sr-only",
        "focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:px-4 focus:py-3",
        "focus:bg-surface-elevated focus:text-sm focus:text-text-primary focus:shadow-cardDark"
      )}
    >
      Skip to content
    </a>
  );
}
