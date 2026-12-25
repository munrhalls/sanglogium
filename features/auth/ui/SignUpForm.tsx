"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/features/auth/state/authClient";
import { AFTER_VERIFYING } from "@/features/auth/core/definitions/afterVerifying";
import { NAME_MAX_LENGTH } from "@/features/auth/core/definitions/nameLimit";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";
import ResendVerification from "./ResendVerification";

interface SignUpFormProps {
  googleEnabled?: boolean;
}

export default function SignUpForm({ googleEnabled }: SignUpFormProps) {
  const searchParams = useSearchParams();
  const emailFromUrl = searchParams.get("email");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const signUp = useSubmit(async (form) => {
    const email = String(form.get("email"));
    const { error } = await authClient.signUp.email({
      email,
      password: String(form.get("password")),
      name: String(form.get("name")).trim(),
      callbackURL: AFTER_VERIFYING,
    });
    if (error) return error.message ?? "Sign up failed.";
    setSentTo(email);
    return null;
  });

  async function handleGoogleSignUp() {
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/account", errorCallbackURL: "/sign-in?notice=google" });
    setGoogleError(error ? error.message ?? "Google sign-in could not start. Please try again." : null);
  }

  if (sentTo) {
    return (
      <div className="card-base w-full max-w-[440px] text-center">
        <h1 className="type-section-hed mb-4">Check your email</h1>
        <p className="type-body mb-2">
          We sent a verification link to <strong>{sentTo}</strong>.
        </p>
        <p className="type-body mb-4 text-text-secondary">
          Click the link to activate your account. The link expires in 1 hour.
        </p>
        <p className="type-body mb-4">
          No email after a few minutes? <ResendVerification email={sentTo} label="Send it again" />
        </p>
        <p className="type-caption text-text-caption">
          Already verified?{" "}
          <Link href="/sign-in" className="text-text-accent underline hover:text-text-primary">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="card-base w-full max-w-[440px]">
      <h1 className="type-section-hed mb-6">Create Account</h1>

      {(signUp.error || googleError) && <FormMessage kind="error">{signUp.error || googleError}</FormMessage>}

      <form onSubmit={signUp.onSubmit} className="space-y-4">
        <div>
          <label htmlFor="name" className="type-caption text-text-caption mb-1 block">
            Name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            required
            className="input-field"
          />
        </div>

        <div>
          <label htmlFor="email" className="type-caption text-text-caption mb-1 block">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={emailFromUrl ?? ''}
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
            autoComplete="new-password"
            maxLength={128}
            required
            minLength={8}
            className="input-field"
          />
        </div>

        <button
          type="submit"
          disabled={signUp.pending}
          className="btn-primary w-full py-3"
        >
          {signUp.pending ? "Creating account..." : "Sign Up"}
        </button>
      </form>

      {googleEnabled && (
        <>
          <div className="my-4 flex items-center">
            <div className="flex-1 border-t border-border-secondary" />
            <span className="type-caption text-text-caption mx-4">or</span>
            <div className="flex-1 border-t border-border-secondary" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignUp}
            className="btn-secondary w-full py-3 flex items-center justify-center gap-2"
          >
            Sign up with Google
          </button>
        </>
      )}

      <p className="mt-4 text-center type-body">
        Already have an account?{" "}
        <Link href="/sign-in" className="text-text-accent underline hover:text-text-primary">
          Sign in
        </Link>
      </p>
    </div>
  );
}
