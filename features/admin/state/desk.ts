"use client";

import { createContext, useContext } from "react";
import type { PaidOrder } from "@/features/checkout";
import { findOrdersAction } from "@/features/admin/actions/findOrdersAction";
import { markSentAction } from "@/features/admin/actions/markSentAction";
import { setShelfAction } from "@/features/admin/actions/setShelfAction";
import { undoSentAction } from "@/features/admin/actions/undoSentAction";
import type { Answer } from "@/features/admin/core/types/adminTypes";

// What the panel's buttons do. The owner's panel asks the shop; the public demo answers in the browser and never asks it.
export type Desk = {
  demo: boolean;
  find: (query: string) => Promise<PaidOrder[]>;
  markSent: (orderId: string, tracking: string) => Promise<Answer>;
  undoSent: (orderId: string) => Promise<Answer>;
  setShelf: (offerId: string, seen: number, count: string) => Promise<Answer>;
};

export const DeskContext = createContext<Desk>({
  demo: false,
  find: findOrdersAction,
  markSent: markSentAction,
  undoSent: undoSentAction,
  setShelf: setShelfAction,
});

export const useDesk = () => useContext(DeskContext);
