"use client";

import { useState, useTransition } from "react";
import { setShelfAction } from "@/features/admin/actions/setShelfAction";
import type { Answer, StockRow } from "@/features/admin/core/types/adminTypes";
import { ask, NO_ANSWER } from "@/features/admin/state/ask";

export function StockItem({ row, onAnswer }: { row: StockRow; onAnswer: (answer: Answer) => void }) {
  const [count, setCount] = useState("");
  // What the shelf held when this row came up, until the shop answers about it. Saving another product refreshes
  // this row too, and a count made before that must still be refused once.
  const [opened, setOpened] = useState<number | null>(row.shelf);
  const [busy, startSaving] = useTransition();
  const forSale = row.shelf - row.reserved;

  const save = () => {
    if (busy) return;
    startSaving(async () => {
      const answer = await ask(() => setShelfAction(row.id, opened ?? row.shelf, count));
      if (answer) setOpened(null);
      if (answer?.ok) setCount("");
      const { ok, text } = answer ?? NO_ANSWER;
      onAnswer({ ok, text: `${row.name}: ${text}` });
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
          <input value={count} onChange={(event) => setCount(event.target.value)} inputMode="numeric" maxLength={5} required autoComplete="off" className="input-field w-24" />
        </label>
        <button type="submit" aria-disabled={busy} className="btn-secondary px-4 py-3 aria-disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
          <span className="sr-only"> the count of {row.name}</span>
        </button>
      </form>
    </li>
  );
}
