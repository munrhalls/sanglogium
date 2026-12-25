"use client";

import { useState } from "react";
import { authClient } from "@/features/auth/state/authClient";
import { AFTER_VERIFYING } from "@/features/auth/core/definitions/afterVerifying";

export default function ResendVerification({ email, label }: { email: string; label: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setState("sending");
    setError(null);
    const answer = await authClient.sendVerificationEmail({ email, callbackURL: AFTER_VERIFYING });
    setError(answer.error ? answer.error.message ?? "The email could not be sent. Please try again." : null);
    setState(answer.error ? "idle" : "sent");
  }

  if (state === "sent") return <span role="status">Verification email sent. Check your inbox and your spam folder.</span>;
  return (
    <>
      <button type="button" onClick={send} disabled={state === "sending"} className="underline hover:no-underline disabled:opacity-50">
        {state === "sending" ? "Sending..." : label}
      </button>
      {error && <span role="alert" className="mt-1 block text-error-500">{error}</span>}
    </>
  );
}
