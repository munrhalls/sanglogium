"use client";

import { type ReactNode, useState } from "react";

export function PeriodSwitch({ panels, start }: { panels: { days: number; content: ReactNode }[]; start: number }) {
  const [chosen, setChosen] = useState(start);
  return (
    <>
      <div role="group" aria-label="Period" className="mt-8 flex gap-2">
        {panels.map((p) => {
          const on = p.days === chosen;
          return (
            <button
              key={p.days}
              type="button"
              aria-pressed={on}
              onClick={() => setChosen(p.days)}
              className={`min-h-11 border px-4${on ? " font-bold underline" : ""}`}
            >
              {p.days} days
            </button>
          );
        })}
      </div>
      {panels.map((p) => (
        <div key={p.days} hidden={p.days !== chosen}>
          {p.content}
        </div>
      ))}
    </>
  );
}
