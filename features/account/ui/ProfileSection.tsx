"use client";

import { NAME_MAX_LENGTH } from "@/features/auth";
import { updateNameAction } from "@/features/account/actions/updateNameAction";
import { FormMessage } from "@/platform/design/ui/FormMessage";
import { useSubmit } from "@/platform/utils/useSubmit";

export default function ProfileSection({ name }: { name: string }) {
  const { error, done, pending, onSubmit } = useSubmit(async (form) => (await updateNameAction(form)).error ?? null);

  return (
    <section>
      <h2 className="type-section-hed mb-4">Profile</h2>

      {error && <FormMessage kind="error">{error}</FormMessage>}
      {done && <FormMessage kind="success">Name updated successfully.</FormMessage>}

      <form onSubmit={onSubmit} className="space-y-4 max-w-[440px]">
        <div>
          <label htmlFor="name" className="type-caption text-text-caption mb-1 block">
            Display Name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            defaultValue={name}
            required
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            className="input-field"
          />
        </div>

        <button
          type="submit"
          disabled={pending}
          className="btn-primary w-full py-3"
        >
          {pending ? "Saving..." : "Update Name"}
        </button>
      </form>
    </section>
  );
}
