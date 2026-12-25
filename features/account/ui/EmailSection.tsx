"use client";

import { changeEmail } from "@/features/auth";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

export default function EmailSection({
  email,
  showEmailChangedBanner = false,
}: {
  email: string;
  showEmailChangedBanner?: boolean;
}) {
  const { error, done, pending, onSubmit } = useSubmit(
    async (form) => (await changeEmail(String(form.get("newEmail")).trim())).error,
    { clearWhenDone: true }
  );

  return (
    <section>
      <h2 className="type-section-hed mb-4">Email Address</h2>

      {showEmailChangedBanner && <FormMessage kind="success">Your email address has been updated.</FormMessage>}
      {error && <FormMessage kind="error">{error}</FormMessage>}
      {done && <FormMessage kind="success">Check your new inbox to confirm the change. Your email won&apos;t update until you click the confirmation link.</FormMessage>}

      <p className="type-body text-text-caption mb-4">Current: {email}</p>

      <form onSubmit={onSubmit} className="space-y-4 max-w-[440px]">
        <div>
          <label htmlFor="newEmail" className="type-caption text-text-caption mb-1 block">
            New Email
          </label>
          <input
            id="newEmail"
            name="newEmail"
            type="email"
            required
            autoComplete="email"
            className="input-field"
          />
        </div>

        <button
          type="submit"
          disabled={pending}
          className="btn-primary w-full py-3"
        >
          {pending ? "Requesting..." : "Change Email"}
        </button>
      </form>
    </section>
  );
}
