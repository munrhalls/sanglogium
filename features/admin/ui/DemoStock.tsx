"use client";

import { useState } from "react";
import { DEMO_STOCK } from "@/features/admin/core/definitions/demoShop";
import type { Answer } from "@/features/admin/core/types/adminTypes";
import { DeskContext, type Desk } from "@/features/admin/state/desk";
import { StockBoard } from "./StockBoard";

const elsewhere = async (): Promise<Answer> => ({ ok: false, text: "Orders are on their own page." });

// The owner's stock page on made-up counts. Changes live in this browser tab and end with a reload.
export function DemoStock() {
  const [rows, setRows] = useState(DEMO_STOCK);
  const desk: Desk = {
    demo: true,
    find: async () => [],
    markSent: elsewhere,
    undoSent: elsewhere,
    setShelf: async (id, _seen, text) => {
      if (!/^\d{1,5}$/.test(text.trim())) return { ok: false, text: "give a whole number of units, 0 or more." };
      const count = Number(text);
      if (count < (rows.find((row) => row.id === id)?.reserved ?? 0)) return { ok: false, text: "not saved, that is fewer than the units reserved for orders." };
      setRows((before) => before.map((row) => (row.id === id ? { ...row, shelf: count } : row)));
      return { ok: true, text: `${count} on the shelf.` };
    },
  };

  return (
    <DeskContext value={desk}>
      <StockBoard rows={rows} />
    </DeskContext>
  );
}
