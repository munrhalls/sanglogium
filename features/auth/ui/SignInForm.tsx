"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/features/auth/state/authClient";
import { safeReturnPath } from "@/features/auth/core/rules/returnPath";
import { signInNotice } from "@/features/auth/core/rules/signInNotice";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";
import ResendVerification from "./ResendVerification";
import SecondStepForm from "./SecondStepForm";

interface SignInFormProps {
  googleEnabled?: boolean;
}

export default function SignInForm({ googleEnabled }: SignInFormProps) {
  const searchParams = useSearchParams();
  const notice = signInNotice(searchParams);
  const destination = searchParams.get("merge") === "1" ? "/account?merge=1" : safeReturnPath(searchParams.get("returnTo"));
  const [step, setStep] = useState<"password" | "code" | "backup">("password");
  const [unverified, setUnverified] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // A full page load: nothing kept in the browser from before the sign-in may be shown after it.
  const enter = () => window.location.assign(destination);

  const signIn = useSubmit(async (form) => {
    const email = String(form.get("email"));
    setUnverified(null);
    const { data, error } = await authClient.signIn.email({ email, password: String(form.get("password")) });
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") setUnverified(email);
      return error.message ?? "Sign in failed.";
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) setStep("code");
    else enter();
    return null;
  });

  async function handleGoogleSignIn() {
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: destination, errorCallbackURL: "/sign-in?notice=google" });
    setGoogleError(error ? error.message ?? "Google sign-in could not start. Please try again." : null);
  }

  return (
    <div className="card-base w-full max-w-[440px]">
      <h1 className="type-section-hed mb-6">Sign In</h1>

      {notice && step === "password" && <FormMessage kind={notice.kind}>{notice.text}</FormMessage>}

      {step !== "password" ? (
        <SecondStepForm
          key={step}
          backup={step === "backup"}
          onSwitch={() => setStep(step === "backup" ? "code" : "backup")}
          onDone={enter}
        />
      ) : (
        <>
          {(signIn.error || googleError) && (
            <FormMessage kind="error">
              {signIn.error || googleError}
              {unverified && (
                <div className="mt-2">
                  <ResendVerification email={unverified} label="Resend verification email" />
                </div>
              )}
            </FormMessage>
          )}

          <form onSubmit={signIn.onSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="type-caption text-text-caption mb-1 block">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="password" className="type-caption text-text-caption mb-1 block">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="input-field"
              />
            </div>

            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="type-caption text-text-accent underline hover:text-text-primary"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={signIn.pending}
              className="btn-primary w-full py-3"
            >
              {signIn.pending ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {googleEnabled && (
            <>
              <div className="my-4 flex items-center">
                <div className="flex-1 border-t border-border-secondary" />
                <span className="type-caption text-text-caption mx-4">or</span>
                <div className="flex-1 border-t border-border-secondary" />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="btn-secondary w-full py-3 flex items-center justify-center gap-2"
                >
                  Sign in with Google
                </button>
              </div>
            </>
          )}
        </>
      )}

      <p className="mt-4 text-center type-body">
        Don&apos;t have an account?{" "}
        <Link href="/sign-up" className="text-text-accent underline hover:text-text-primary">
          Sign up
        </Link>
      </p>
    </div>
  );
}
