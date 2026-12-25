"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/features/auth/state/authClient";
import { useSubmit } from "@/platform/utils/useSubmit";
import { FormMessage } from "@/platform/design/ui/FormMessage";

export default function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const ask = useSubmit(async (form) => {
    const { error } = await authClient.requestPasswordReset({ email: String(form.get("email")), redirectTo: "/reset-password" });
    return error ? error.message ?? "The link could not be sent. Please try again." : null;
  });

  return (
    <div className="card-base w-full max-w-[440px]">
      <h1 className="type-section-hed mb-6">Reset Password</h1>

      {ask.error && <FormMessage kind="error">{ask.error}</FormMessage>}

      {ask.done && (
        <FormMessage kind="success">
          If an account exists for this email, a reset link has been sent.
          Please check your inbox.
        </FormMessage>
      )}

      <form onSubmit={ask.onSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="type-caption text-text-caption mb-1 block">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="username"
            defaultValue={searchParams.get("email") ?? ""}
            className="input-field"
          />
        </div>

        <button
          type="submit"
          disabled={ask.pending}
          className="btn-primary w-full py-3"
        >
          {ask.pending ? "Sending..." : "Send Reset Link"}
        </button>
      </form>

      <p className="mt-4 text-center type-body">
        Remember your password?{" "}
        <Link href="/sign-in" className="text-text-accent underline hover:text-text-primary">
          Sign in
        </Link>
      </p>
    </div>
  );
}
