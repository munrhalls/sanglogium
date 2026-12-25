"use client";

import { useState } from "react";
import { textHolds } from "@/features/admin/core/rules/textHolds";
import type { Answer, StockRow } from "@/features/admin/core/types/adminTypes";
import { NO_ANSWER } from "@/features/admin/state/ask";
import { AnswerBar } from "./AnswerBar";
import { StockItem } from "./StockItem";

const SHOWN = 50;

// Null: the products' names did not load.
export function StockBoard({ rows }: { rows: StockRow[] | null }) {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  // The rows as the page was opened, in their places. A save brings new numbers for every product, but only a product
  // the shop has answered about shows them: a count is compared with the number on the page, so it must not move by itself.
  const [opened] = useState(rows);
  const [answered, setAnswered] = useState<string[]>([]);

  if (!rows || !opened) {
    return (
      <p role="alert" className="type-body mt-6 rounded-md border border-warning-500 p-4">
        The product list did not load. Nothing is lost. Reload to try again.
      </p>
    );
  }

  const show = (row: StockRow, answer: Answer | null) => {
    if (answer) setAnswered((before) => [...before, row.id]);
    const { ok, text } = answer ?? NO_ANSWER;
    setAnswer({ ok, text: `${row.name}: ${text}` });
  };

  const now = new Map(rows.map((row) => [row.id, row]));
  const matching = opened.filter((row) => textHolds(row.name, query));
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
          <StockItem key={row.id} row={(answered.includes(row.id) && now.get(row.id)) || row} onAnswer={(answer) => show(row, answer)} />
        ))}
      </ul>
    </>
  );
}
