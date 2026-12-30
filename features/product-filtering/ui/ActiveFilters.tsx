"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { SelectionChips } from "./SelectionChips";
import { useAddress } from "@/features/product-filtering/state/useAddress";
import { buildChips } from "@/features/product-filtering/core/rules/buildChips";
import { clearAllAddress, removeChipAddress } from "@/features/product-filtering/core/rules/chipAddress";
import type { ControlModel } from "@/features/product-filtering/core/types/controlModel";

// The chips joined to the URL: the address's selections as chips, and the one shared write every removal goes through. The host places it where the active filters are shown.
// The button that was pressed goes with its chip, and the focus with it. The focus then moves to the chip that took the place (or "Clear all"), and to the sort menu when no chip is left.
// Only when the button had it: a tap on an iPhone does not focus a button, and a sort menu that gets the focus there opens its picker.

export function ActiveFilters({ model }: { model: ControlModel }) {
  const { state, write } = useAddress(model);
  const chips = useMemo(() => buildChips(model, state), [model, state]);
  const box = useRef<HTMLDivElement>(null);
  const emptied = useRef<number | null>(null); // the place of the chip just taken out

  useLayoutEffect(() => {
    if (emptied.current === null) return;
    const buttons = box.current?.querySelectorAll("button") ?? [];
    const next = buttons[Math.min(emptied.current, buttons.length - 1)] ?? document.querySelector<HTMLElement>("main select");
    next?.focus({ preventScroll: true });
    emptied.current = null;
  }, [chips]);

  const leave = (place: number) => {
    emptied.current = box.current?.contains(document.activeElement) ? place : null;
  };

  return (
    <div ref={box}>
      <SelectionChips
        chips={chips}
        onRemove={(chip) => {
          leave(chips.indexOf(chip));
          write((contract, address) => removeChipAddress(contract, address, chip));
        }}
        onClear={() => {
          leave(0);
          write((contract, address) => clearAllAddress(contract, address, model));
        }}
      />
    </div>
  );
}
