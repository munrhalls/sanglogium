"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/features/auth/state/authClient";
import { useSubmit } from "@/platform/utils/useSubmit";
import { FormMessage } from "@/platform/design/ui/FormMessage";

export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");

  const [linkUsedUp, setLinkUsedUp] = useState(!token || searchParams.get("error") !== null);
  const reset = useSubmit(async (form) => {
    const password = String(form.get("password"));
    if (password !== String(form.get("confirmPassword"))) return "Passwords do not match.";
    const { error } = await authClient.resetPassword({ newPassword: password, token: token ?? "" });
    if (error?.code === "INVALID_TOKEN") {
      setLinkUsedUp(true);
      return "This link does not work any more.";
    }
    return error ? error.message ?? "The password could not be changed. Please try again." : null;
  });

  useEffect(() => {
    if (reset.done) {
      const timer = setTimeout(() => {
        router.push("/sign-in");
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [reset.done, router]);

  return (
    <div className="card-base w-full max-w-[440px]">
      <h1 className="type-section-hed mb-6">Set New Password</h1>

      {linkUsedUp ? (
        <>
          <FormMessage kind="error">
            This link has expired or was already used.{" "}
            <Link href="/forgot-password" className="underline">
              Request a new link
            </Link>
          </FormMessage>
        </>
      ) : (
        <>
          {reset.error && <FormMessage kind="error">{reset.error}</FormMessage>}

          {reset.done && (
            <FormMessage kind="success">
              Password reset successfully. Redirecting to sign in...
            </FormMessage>
          )}

          <form onSubmit={reset.onSubmit} className="space-y-4">
            <div>
              <label htmlFor="password" className="type-caption text-text-caption mb-1 block">
                New Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="confirmPassword" className="type-caption text-text-caption mb-1 block">
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                className="input-field"
              />
            </div>

            <button
              type="submit"
              disabled={reset.pending || reset.done}
              className="btn-primary w-full py-3"
            >
              {reset.pending ? "Resetting..." : "Reset Password"}
            </button>
          </form>
        </>
      )}

      <p className="mt-4 text-center type-body">
        <Link href="/sign-in" className="text-text-accent underline hover:text-text-primary">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
