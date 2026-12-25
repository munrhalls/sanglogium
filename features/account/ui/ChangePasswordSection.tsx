"use client";

import Link from "next/link";
import { changePassword } from "@/features/auth";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

export default function ChangePasswordSection({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const { error, done, pending, onSubmit } = useSubmit(
    async (form) => {
      const newPassword = String(form.get("newPassword"));
      if (newPassword !== String(form.get("confirmPassword"))) return "New passwords do not match.";
      return (await changePassword({ currentPassword: String(form.get("currentPassword")), newPassword })).error;
    },
    { clearWhenDone: true }
  );

  return (
    <section>
      <h2 className="type-section-hed mb-4">Change Password</h2>

      {!hasPassword ? (
        <p className="type-body text-text-secondary">You sign in with Google, so there is no password to change. <Link href={`/forgot-password?email=${encodeURIComponent(email)}`} className="text-text-accent underline hover:text-text-primary">Set a password</Link> to be able to sign in without Google too.</p>
      ) : (
        <>
          {error && <FormMessage kind="error">{error}</FormMessage>}
          {done && <FormMessage kind="success">Password changed successfully. All other devices have been signed out.</FormMessage>}

          <form onSubmit={onSubmit} className="space-y-4 max-w-[440px]">
            <div>
              <label htmlFor="currentPassword" className="type-caption text-text-caption mb-1 block">
                Current Password
              </label>
              <input
                id="currentPassword"
                name="currentPassword"
                type="password"
                required
                autoComplete="current-password"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="newPassword" className="type-caption text-text-caption mb-1 block">
                New Password
              </label>
              <input
                id="newPassword"
                name="newPassword"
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
              disabled={pending}
              className="btn-primary w-full py-3"
            >
              {pending ? "Changing..." : "Change Password"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
