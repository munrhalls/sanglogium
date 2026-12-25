"use client";

import { updatePreferencesAction } from "@/features/account/actions/updatePreferencesAction";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

export default function NotificationsSection({
  marketingEmailsOptIn,
}: {
  marketingEmailsOptIn: boolean | null;
}) {
  const { error, done, pending, onSubmit } = useSubmit(async (form) => (await updatePreferencesAction(form)).error ?? null);

  return (
    <section>
      <h2 className="type-section-hed mb-4">Notifications</h2>

      {marketingEmailsOptIn === null ? (
        <FormMessage kind="info">Your email preferences could not be loaded. Reload the page to try again.</FormMessage>
      ) : (
        <>
          {error && <FormMessage kind="error">{error}</FormMessage>}
          {done && <FormMessage kind="success">Notification preferences saved.</FormMessage>}

          <form onSubmit={onSubmit} className="space-y-4 max-w-[440px]">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="marketingEmailsOptIn"
                value="on"
                defaultChecked={marketingEmailsOptIn}
                className="mt-1 h-5 w-5 rounded border-border-primary bg-surface-elevated text-brand-400 focus:ring-brand-400 focus:ring-offset-0"
              />
              <span className="type-body">
                Send me marketing emails about new products, offers, and promotions
              </span>
            </label>

            <button
              type="submit"
              disabled={pending}
              className="btn-primary w-full py-3"
            >
              {pending ? "Saving..." : "Save Preferences"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
