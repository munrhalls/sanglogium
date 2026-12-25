"use client";

import { authClient } from "@/features/auth/state/authClient";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

// The second step of signing in: the code from the authenticator app, or one of the backup codes when the phone is gone.
export default function SecondStepForm({ backup, onSwitch, onDone }: { backup: boolean; onSwitch: () => void; onDone: () => void }) {
  const verify = useSubmit(async (form) => {
    const code = String(form.get("code")).trim();
    const trustDevice = form.get("trustDevice") === "on";
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (error?.code === "INVALID_TWO_FACTOR_COOKIE") return "This step took too long. Reload the page and sign in again.";
    if (error) return error.message ?? "Invalid code.";
    onDone();
    return null;
  });

  return (
    <>
      {verify.error && <FormMessage kind="error">{verify.error}</FormMessage>}
      <form onSubmit={verify.onSubmit} className="space-y-4">
        <div>
          <label htmlFor={backup ? "backupCode" : "code"} className="type-caption text-text-caption mb-1 block">
            {backup ? "Backup code" : "Authenticator code"}
          </label>
          <input
            id={backup ? "backupCode" : "code"}
            name="code"
            type="text"
            inputMode={backup ? "text" : "numeric"}
            autoComplete={backup ? "off" : "one-time-code"}
            required
            maxLength={backup ? 20 : 8}
            placeholder={backup ? "xxxxx-xxxxx" : "000000"}
            className="input-field"
          />
        </div>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            name="trustDevice"
            value="on"
            className="mt-1 h-5 w-5 rounded border-border-primary bg-surface-elevated text-brand-400 focus:ring-brand-400 focus:ring-offset-0"
          />
          <span className="type-body">Remember this device for 30 days</span>
        </label>

        <button type="submit" disabled={verify.pending} className="btn-primary w-full py-3">
          {verify.pending ? "Verifying..." : "Verify and sign in"}
        </button>
      </form>

      <button type="button" onClick={onSwitch} className="mt-4 type-caption text-text-accent underline hover:text-text-primary">
        {backup ? "Use my authenticator app" : "Lost your phone? Use a backup code"}
      </button>
    </>
  );
}
