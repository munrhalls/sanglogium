"use client";

import type { Ref } from "react";
import type { Answer } from "@/features/admin/core/types/adminTypes";
import { cn } from "@/platform/utils/tailwind";

// What the last change did. It stays on screen wherever the owner scrolled, and screen readers hear it.
export function AnswerBar({ answer, onClose, ref }: { answer: Answer | null; onClose: () => void; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} role="status" tabIndex={-1} className="fixed inset-x-4 bottom-4 z-20 mx-auto max-w-2xl">
      {answer && (
        <div className={cn("flex items-start justify-between gap-4 rounded-md border bg-surface-elevated p-4 shadow-cardHover", answer.ok ? "border-success-500" : "border-warning-500")}>
          <p className="type-body [overflow-wrap:anywhere]">{answer.text}</p>
          <button type="button" onClick={onClose} className="shrink-0 text-sm text-text-body underline">
            Close
          </button>
        </div>
      )}
    </div>
  );
}
