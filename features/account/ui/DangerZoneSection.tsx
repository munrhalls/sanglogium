"use client";

import { useState } from "react";
import { deleteAccount } from "@/features/auth";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

export default function DangerZoneSection({ hasPassword }: { hasPassword: boolean }) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const { error, done, pending, onSubmit } = useSubmit(async (form) =>
    (await deleteAccount(hasPassword ? String(form.get("password")) : undefined)).error
  );

  return (
    <section className="border border-error-500 rounded p-4 max-w-[440px]">
      <h2 className="type-section-hed mb-4 text-error-500">Danger Zone</h2>

      <div className="space-y-4">
        <a
          href="/api/account/export"
          download="sang-logium-export.json"
          className="btn-secondary w-full py-3 block text-center"
        >
          Export my data
        </a>

        <div>
          {done ? (
            <p className="text-sm text-error-500">
              Check your email and open the link we sent to finish deleting your
              account. Open it in this browser. This cannot be undone.
            </p>
          ) : !showDeleteConfirm ? (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="btn-secondary w-full py-3 text-error-500 border-error-500 hover:bg-error-500/10 hover:text-error-500"
            >
              Delete my account
            </button>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <p className="text-sm text-error-500">
                This action cannot be undone. Your orders stay in the shop&apos;s records. {hasPassword ? "Enter your password to confirm." : "We will email you a link to confirm."}
              </p>

              {error && <FormMessage kind="error">{error}</FormMessage>}

              {hasPassword && (
                <div>
                  <label
                    htmlFor="deletePassword"
                    className="type-caption text-text-caption mb-1 block"
                  >
                    Password
                  </label>
                  <input
                    id="deletePassword"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    className="input-field"
                  />
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="btn-secondary flex-1 py-3"
                  disabled={pending}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="btn-secondary flex-1 py-3 bg-error-500 text-white border-error-500 hover:bg-error-700 hover:text-white"
                >
                  {pending ? "Deleting..." : "Delete account"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
