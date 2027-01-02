"use client";

import { Suspense, useMemo } from "react";
import { SortSelect } from "./SortSelect";
import { useAddress } from "@/features/product-filtering/state/useAddress";
import { useKeptPlace } from "@/features/product-filtering/state/keptPlace";
import { buildSortOptions } from "@/features/product-filtering/core/rules/buildSortOptions";
import { currentSortId } from "@/features/product-filtering/core/rules/currentSortId";
import { sortAddress } from "@/features/product-filtering/core/rules/sortAddress";
import type { ControlModel } from "@/features/product-filtering/core/types/controlModel";

// The sort menu joined to the URL: the entries of the model's sorts, the one the address's sort stands for, and the one shared write every choice goes through.
// The host places it; the product count and the filter sheet's trigger are not its business.
// The focus stays on it when the first choice builds the page anew (state/keptPlace.ts).

export function SortControl({ model }: { model: ControlModel }) {
  const options = useMemo(() => buildSortOptions(model), [model]);
  if (!options.length) return null;
  // Match the native select's intrinsic width and wrapping before the URL is ready.
  return (
    <Suspense fallback={
      <div inert className="invisible">
        <SortSelect options={options} value="" onChange={() => {}} />
      </div>
    }>
      <AddressSort model={model} options={options} />
    </Suspense>
  );
}

function AddressSort({ model, options }: { model: ControlModel; options: ReturnType<typeof buildSortOptions> }) {
  const box = useKeptPlace<HTMLDivElement>("sort");
  const { state, write } = useAddress(model);
  return (
    <div ref={box}>
      <SortSelect
        options={options}
        value={currentSortId(options, state.sort)}
        onChange={(id) => write((contract, address) => sortAddress(contract, address, options, id))}
      />
    </div>
  );
}
