"use client";

import { useEffect, useRef, useState } from "react";
import { DualRangeSlider } from "./DualRangeSlider";
import { formatRangeValue } from "@/features/product-filtering/core/rules/formatRangeValue";
import { rangeScale } from "@/features/product-filtering/core/rules/rangeScale";
import type { PanelClick, PanelControl } from "@/features/product-filtering/core/types/panel";
import type { RangeSelection } from "@/features/product-filtering/core/types/urlState";

// A range as the shopper drags it. The thumbs follow the pointer at once (a local draft); the selection is reported once, when the thumb is let go,
// because each report is a round trip to the server. The draft is dropped when the address shows another selection (the report itself, Back, a shared link).

export function RangeField({
  control,
  onClick,
}: {
  control: Extract<PanelControl, { kind: "range" }>;
  onClick: (click: PanelClick) => void;
}) {
  const scale = rangeScale(control.path, control.span);
  const committed = control.selected ?? { min: scale.min, max: scale.max };
  const [draft, setDraft] = useState<RangeSelection | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const keyHeld = useRef(false);

  useEffect(() => {
    setDraft(null);
  }, [committed.min, committed.max]);

  const shown = draft ?? committed;
  const commit = () => {
    if (!draft || (draft.min === committed.min && draft.max === committed.max)) return;
    onClick({ kind: "range", path: control.path, min: draft.min, max: draft.max });
  };

  // The browser's own `change` event (React's onChange is `input`) comes when the pointer lets a thumb go, and when a screen reader moves one, with no pointer and no key.
  // An arrow key sends it at every step, so while a key is down nothing is reported; its release reports.
  useEffect(() => {
    const element = box.current;
    const letGo = () => {
      if (!keyHeld.current) commit();
    };
    element?.addEventListener("change", letGo);
    return () => element?.removeEventListener("change", letGo);
  });

  return (
    <div
      ref={box}
      className="flex flex-col gap-2"
      onKeyDown={() => {
        keyHeld.current = true;
      }}
      onKeyUp={() => {
        keyHeld.current = false;
        commit();
      }}
      onBlur={() => {
        keyHeld.current = false;
      }}
    >
      <span className="type-overline">{control.label}</span>
      <DualRangeSlider
        min={scale.min}
        max={scale.max}
        step={scale.step}
        name={control.label}
        minValue={shown.min}
        maxValue={shown.max}
        minLabel={formatRangeValue(control.path, shown.min)}
        maxLabel={formatRangeValue(control.path, shown.max)}
        onChangeMin={(min) => setDraft({ min, max: shown.max })}
        onChangeMax={(max) => setDraft({ min: shown.min, max })}
      />
    </div>
  );
}
