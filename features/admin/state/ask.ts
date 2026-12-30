"use client";

import { unstable_rethrow } from "next/navigation";
import type { Answer } from "@/features/admin/core/types/adminTypes";

export const NO_ANSWER: Answer = {
  ok: false,
  text: "The shop did not answer. Reload the page to see what was saved, then try again.",
};

// Runs one server action. Null: no answer came back (offline, or the shop broke).
// "Page not found" passes through to the closed door, which tells the owner how to come back in.
export async function ask<T>(action: () => Promise<T>): Promise<T | null> {
  try {
    return await action();
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
