"use client";

import { useState, useTransition } from "react";
import type { Answer, StockRow } from "@/features/admin/core/types/adminTypes";
import { ask } from "@/features/admin/state/ask";
import { useDesk } from "@/features/admin/state/desk";

// onAnswer gets null when no answer came back.
export function StockItem({ row, onAnswer }: { row: StockRow; onAnswer: (answer: Answer | null) => void }) {
  const desk = useDesk();
  const [count, setCount] = useState("");
  const [busy, startSaving] = useTransition();
  const forSale = row.shelf - row.reserved;

  const save = () => {
    if (busy) return;
    startSaving(async () => {
      const answer = await ask(() => desk.setShelf(row.id, row.shelf, count));
      if (answer?.ok) setCount("");
      onAnswer(answer);
    });
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border-secondary py-4">
      <div className="min-w-0 grow basis-64 [overflow-wrap:anywhere]">
        <h2 className="type-card-title">{row.name}</h2>
        <p className="mt-1 text-sm text-text-secondary">
          <strong className={forSale === 0 ? "text-warning-500" : "text-text-body"}>{forSale} for sale</strong> · {row.reserved} reserved · {row.shelf} on the shelf
        </p>
      </div>
      <form action={save} className="flex items-end gap-2">
        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          <span>
            Counted<span className="sr-only"> on the shelf, {row.name}</span>
          </span>
          <input value={count} onChange={(event) => setCount(event.target.value)} inputMode="numeric" maxLength={5} pattern="\s*\d{1,5}\s*" title="A whole number of units, 0 or more" required autoComplete="off" className="input-field w-24" />
        </label>
        <button type="submit" aria-disabled={busy} className="btn-secondary px-4 py-3 aria-disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
          <span className="sr-only"> the count of {row.name}</span>
        </button>
      </form>
    </li>
  );
}
