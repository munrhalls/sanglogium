"use client";

import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { saveAddressAction } from "@/features/checkout/actions/saveAddressAction";
import CheckoutStepper from "./CheckoutStepper";
import { ADDRESS_FIELDS, REGIONS, type Address } from "@/features/address";
import { Field } from "@/platform/design/ui/Field";

type Form = Address & { email: string };
type Fault = { field?: keyof Form; message: string };

const EMAIL_FIELD = { label: "Email", maxLength: 254, type: "email", autoComplete: "email" };

interface AddressFormProps {
  initialAddress?: Partial<Address>;
  initialEmail?: string;
}

export default function AddressForm({ initialAddress, initialEmail }: AddressFormProps) {
  // The inputs hold the typed text, not this component, so text typed before this code has loaded stays.
  // `sent` is what the inputs fall back to if React resets the form.
  const [sent, setSent] = useState<Form | null>(null);
  const start: Partial<Form> = sent ?? { ...initialAddress, email: initialEmail };
  const [fault, setFault] = useState<Fault | null>(null);
  const [isSaving, startSaving] = useTransition();

  // On a phone the field at fault can be screens away from the button, so the page moves to it.
  useEffect(() => {
    if (!fault?.field) return;
    const input = document.getElementById(`address-${fault.field}`);
    input?.scrollIntoView({ block: "center" });
    input?.focus({ preventScroll: true });
  }, [fault]);

  // The call stays inside a transition, so a redirect thrown by the action still reaches Next's redirect handling.
  const save = (data: FormData) => {
    const typed = Object.fromEntries(data) as unknown as Form;
    const { email, ...address } = typed;
    setSent(typed);
    setFault(null);
    startSaving(async () => {
      try {
        setFault(await saveAddressAction(address, email));
      } catch (err) {
        unstable_rethrow(err); // the redirect to the shipping step
        setFault({ message: "The address could not be saved. Check your connection and try again." });
      }
    });
  };

  const field = (name: Exclude<keyof Form, "regionCode">) => (
    <Field
      id={`address-${name}`}
      name={name}
      {...(name === "email" ? EMAIL_FIELD : ADDRESS_FIELDS[name])}
      required
      defaultValue={start[name]}
      fault={fault?.field === name ? fault.message : undefined}
    />
  );

  return (
    <div className="mx-auto w-full max-w-xl">
      <CheckoutStepper currentStep={1} />
      <h1 className="type-section-hed mb-10 text-center">Shipping Address</h1>

      {/* onSubmit, because React empties a form after its action, and a refused address must stay typed.
          action, because React keeps a press that comes before this code has loaded and runs it then; without it
          the browser would put the whole address into the page's URL. */}
      <form
        action={save}
        onSubmit={(event) => {
          event.preventDefault();
          save(new FormData(event.currentTarget));
        }}
        onChange={() => setFault(null)}
        className="space-y-4"
      >
        <p className="type-overline section-header-anchor mb-6">
          Contact Information
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {field("firstName")}
          {field("lastName")}
        </div>
        {field("email")}
        {field("phone")}

        <p className="type-overline section-header-anchor mb-6 mt-12">
          Shipping Address
        </p>

        <div>
          <label htmlFor="address-regionCode" className="type-caption mb-1.5 block">
            {ADDRESS_FIELDS.regionCode.label}
          </label>
          <select
            id="address-regionCode"
            name="regionCode"
            autoComplete={ADDRESS_FIELDS.regionCode.autoComplete}
            defaultValue={start.regionCode}
            required
            className="input-select w-full"
          >
            {REGIONS.map((region) => (
              <option key={region.code} value={region.code}>
                {region.label}
              </option>
            ))}
          </select>
          {fault?.field === "regionCode" && (
            <p role="alert" className="mt-1.5 text-sm text-error-500">
              {fault.message}
            </p>
          )}
        </div>

        {field("city")}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr]">
          {field("street")}
          {field("streetNumber")}
        </div>
        {field("postalCode")}

        {fault && !fault.field && (
          <p
            role="alert"
            className="rounded border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-500"
          >
            {fault.message}
          </p>
        )}

        <button type="submit" disabled={isSaving} className="btn-cart-large mt-8 w-full">
          {isSaving ? (
            <span className="inline-flex items-center gap-2">
              <span className="rounded-full inline-block h-4 w-4 animate-spin border-2 border-brand-700/40 border-t-brand-700" />
              Saving...
            </span>
          ) : (
            "Continue to Shipping"
          )}
        </button>
      </form>
    </div>
  );
}
