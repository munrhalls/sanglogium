"use client";

import { useActionState } from "react";
import { addUnitsAction } from "@/features/admin/actions/addUnitsAction";

export function AddUnitsForm() {
  const [answer, submit, pending] = useActionState(addUnitsAction, "");
  return (
    <form action={submit} className="mt-4 flex flex-wrap items-end gap-3">
      <label className="flex flex-col text-sm">
        Product id
        <input name="productId" type="text" required className="border px-2 py-1" />
      </label>
      <label className="flex flex-col text-sm">
        Units (negative removes)
        <input name="units" type="number" step="1" required className="border px-2 py-1" />
      </label>
      <button type="submit" disabled={pending} className="border px-3 py-1">
        Add units
      </button>
      <p role="status" className="w-full text-sm">{answer}</p>
    </form>
  );
}
