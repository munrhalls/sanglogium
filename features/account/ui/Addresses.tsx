"use client";

import { useState } from "react";
import { addAddressAction } from "@/features/account/actions/addAddressAction";
import { updateAddressAction } from "@/features/account/actions/updateAddressAction";
import { removeAddressAction } from "@/features/account/actions/removeAddressAction";
import { ADDRESS_FIELDS, REGIONS, type Address } from "@/features/address";
import { Field } from "@/platform/design/ui/Field";

interface AddressesClientProps {
  addresses: (Address & { _key: string })[];
}

export default function Addresses({ addresses }: AddressesClientProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [addFormKey, setAddFormKey] = useState("add");
  // The inputs hold the typed text. `sent` is what they fall back to if React resets the form.
  const [sent, setSent] = useState<Partial<Address> | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const editingAddress = addresses.find((a) => a._key === editingKey);
  const start = sent ?? editingAddress;

  function edit(addressKey: string | null) {
    setEditingKey(addressKey);
    setSent(null);
    setSaveError(null);
    setSaveSuccess(null);
  }

  async function save(formData: FormData) {
    setIsSaving(true);
    setSent(Object.fromEntries(formData) as Partial<Address>);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const result = editingKey
        ? await updateAddressAction(editingKey, formData)
        : await addAddressAction(formData);

      if ("error" in result && result.error) {
        setSaveError(result.error);
      } else {
        setSaveSuccess(editingKey ? "Address updated." : "Address added.");
        setEditingKey(null);
        setSent(null);
        setAddFormKey(`add-${Date.now()}`);
      }
    } catch {
      setSaveError("The address could not be saved. Check your connection and try again.");
    }

    setIsSaving(false);
  }

  async function handleRemove(addressKey: string) {
    setRemoveError(null);
    setRemovingKey(addressKey);

    try {
      const result = await removeAddressAction(addressKey);
      if (result.error) {
        setRemoveError(result.error);
      } else if (addressKey === editingKey) {
        edit(null);
      }
    } catch {
      setRemoveError("The address could not be removed. Check your connection and try again.");
    }

    setRemovingKey(null);
  }

  const field = (name: Exclude<keyof Address, "regionCode">) => (
    <Field
      id={`saved-${name}`}
      name={name}
      {...ADDRESS_FIELDS[name]}
      required
      defaultValue={start?.[name]}
      // Edit is pressed in the list below the form: the page moves to the form it filled.
      autoFocus={editingKey !== null && name === "firstName"}
    />
  );

  return (
    <div className="space-y-8">
      <section>
        <h2 className="type-section-hed mb-4">
          {editingKey ? "Edit Address" : "Add New Address"}
        </h2>

        {/* onSubmit, because React empties a form after its action, and a refused address must stay typed.
            action, because React keeps a press that comes before this code has loaded and runs it then; without it
            the browser would put the whole address into the page's URL. */}
        <form
          key={editingKey ?? addFormKey}
          action={save}
          onSubmit={(event) => {
            event.preventDefault();
            void save(new FormData(event.currentTarget));
          }}
          className="space-y-4 max-w-[440px]"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {field("firstName")}
            {field("lastName")}
          </div>
          {field("phone")}

          <div>
            <label htmlFor="saved-regionCode" className="type-caption mb-1.5 block">
              {ADDRESS_FIELDS.regionCode.label}
            </label>
            <select
              id="saved-regionCode"
              name="regionCode"
              autoComplete={ADDRESS_FIELDS.regionCode.autoComplete}
              defaultValue={start?.regionCode}
              required
              className="input-select w-full"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {field("city")}
          <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr] gap-4">
            {field("street")}
            {field("streetNumber")}
          </div>
          {field("postalCode")}

          {saveError && (
            <p
              role="alert"
              className="rounded border border-error-500 bg-error-500/10 p-3 text-error-500 type-caption"
            >
              {saveError}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isSaving}
              className="btn-primary flex-1 py-3"
            >
              {isSaving
                ? editingKey
                  ? "Saving..."
                  : "Adding..."
                : editingKey
                ? "Update Address"
                : "Add Address"}
            </button>

            {editingKey && (
              <button
                type="button"
                onClick={() => edit(null)}
                disabled={isSaving}
                className="btn-secondary py-3 px-4"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        {/* Always on the page: a screen reader reads out only text that arrives in a region it already knows. */}
        <div role="status" className="max-w-[440px]">
          {saveSuccess && (
            <p className="mt-4 rounded border border-success-500 bg-success-500/10 p-3 text-success-500 type-caption">
              {saveSuccess}
            </p>
          )}
        </div>
      </section>

      <section>
        <h2 className="type-section-hed mb-4">Saved Addresses</h2>

        {removeError && (
          <p
            role="alert"
            className="mb-4 rounded border border-error-500 bg-error-500/10 p-3 text-error-500 type-caption"
          >
            {removeError}
          </p>
        )}

        {addresses.length === 0 ? (
          <p className="text-gray-500">No saved addresses yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((address) => (
              <div key={address._key} className="card-base p-4">
                <p className="font-medium">
                  {address.firstName} {address.lastName}
                </p>
                <p className="text-sm text-gray-600">{address.phone}</p>
                <p className="text-sm text-gray-600">
                  {address.street} {address.streetNumber}
                </p>
                <p className="text-sm text-gray-600">
                  {address.postalCode} {address.city}
                </p>
                <p className="text-sm text-gray-600">
                  {REGIONS.find((r) => r.code === address.regionCode)?.label ||
                    address.regionCode}
                </p>

                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={() => edit(address._key)}
                    disabled={isSaving}
                    className="btn-secondary py-2 px-4"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemove(address._key)}
                    disabled={removingKey === address._key}
                    className="btn-secondary py-2 px-4"
                  >
                    {removingKey === address._key ? "Removing..." : "Remove"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
