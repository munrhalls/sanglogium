"use client";

import { useState } from "react";
import { textHolds } from "@/features/admin/core/rules/textHolds";
import type { Answer, StockRow } from "@/features/admin/core/types/adminTypes";
import { AnswerBar } from "./AnswerBar";
import { StockItem } from "./StockItem";

const SHOWN = 50;

// Null: the products' names did not load.
export function StockBoard({ rows }: { rows: StockRow[] | null }) {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  // A saved row stays where the owner is working; the next visit sorts again.
  const [places] = useState(() => new Map(rows?.map((row, place) => [row.id, place] as const)));

  if (!rows) {
    return (
      <p role="alert" className="type-body mt-6 rounded-md border border-warning-500 p-4">
        The product list did not load. Nothing is lost. Reload to try again.
      </p>
    );
  }

  const placeOf = (row: StockRow) => places.get(row.id) ?? 0;
  const matching = rows.filter((row) => textHolds(row.name, query)).sort((a, b) => placeOf(a) - placeOf(b));
  return (
    <>
      <p className="type-body mt-4 max-w-2xl">
        Count what lies on the shelf, orders not sent yet included, and save the number. The shop sells what is not reserved for those orders.
      </p>
      <label className="mt-6 flex flex-col gap-1 text-sm text-text-secondary">
        Find a product by its name
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" spellCheck={false} className="input-field" />
      </label>
      <p role="status" className="mt-3 text-sm text-text-secondary">
        {matching.length} {matching.length === 1 ? "product" : "products"}, the fewest for sale first
        {matching.length > SHOWN && `. The first ${SHOWN} are shown; type a name to find the rest`}.
      </p>
      <AnswerBar answer={answer} onClose={() => setAnswer(null)} />
      <ul className="mt-2">
        {matching.slice(0, SHOWN).map((row) => (
          <StockItem key={row.id} row={row} onAnswer={setAnswer} />
        ))}
      </ul>
    </>
  );
}
