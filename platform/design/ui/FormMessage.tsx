import type { ReactNode } from "react";

const LOOK = {
  error: "border-error-500 bg-error-500/10 text-error-500",
  success: "border-success-500 bg-success-500/10 text-success-500",
  info: "border-border-primary bg-surface-elevated text-text-secondary",
};

// The box a form shows after a try. Screen readers read it out at once.
export function FormMessage({ kind, children }: { kind: keyof typeof LOOK; children: ReactNode }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`mb-4 rounded border p-3 type-caption ${LOOK[kind]}`}>
      {children}
    </div>
  );
}
