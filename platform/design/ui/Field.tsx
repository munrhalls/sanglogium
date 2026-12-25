import type { ComponentProps } from "react";

interface FieldProps extends ComponentProps<"input"> {
  id: string;
  label: string;
  hint?: string;
  fault?: string;
}

// A labelled input. Its hint and its fault are tied to it, so a screen reader reads them with the label.
export function Field({ id, label, hint, fault, ...input }: FieldProps) {
  const notes = [hint && `${id}-hint`, fault && `${id}-fault`].filter(Boolean).join(" ");

  return (
    <div>
      <label htmlFor={id} className="type-caption mb-1.5 block">
        {label}
      </label>
      <input
        id={id}
        type="text"
        aria-invalid={fault ? true : undefined}
        aria-describedby={notes || undefined}
        className="input-field aria-[invalid=true]:border-error-500"
        {...input}
      />
      {fault && (
        <p id={`${id}-fault`} role="alert" className="mt-1.5 text-sm text-error-500">
          {fault}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="type-caption mt-1.5 text-text-caption">
          {hint}
        </p>
      )}
    </div>
  );
}
