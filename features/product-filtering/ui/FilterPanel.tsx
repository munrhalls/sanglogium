"use client";

import { useMemo } from "react";
import { PanelBody } from "./PanelBody";
import { useAddress } from "@/features/product-filtering/state/useAddress";
import { clickAddress } from "@/features/product-filtering/core/rules/clickAddress";
import { withSelections } from "@/features/product-filtering/core/rules/withSelections";
import type { ControlModel } from "@/features/product-filtering/core/types/controlModel";
import type { Panel } from "@/features/product-filtering/core/types/panel";

// The panel joined to the URL: the server's panel with the address's selections drawn in it, and the one shared write every click goes through.
// The sidebar mounts this; so does the sheet.

export function FilterPanel({ model, panel }: { model: ControlModel; panel: Panel }) {
  const { state, write } = useAddress(model);
  const shown = useMemo(() => withSelections(panel, state), [panel, state]);
  return <PanelBody panel={shown} onClick={(click) => write((contract, address) => clickAddress(contract, address, click))} />;
}
