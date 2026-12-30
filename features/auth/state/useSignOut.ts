"use client";

import { authClient } from "@/features/auth/state/authClient";
import { clearAuthHint } from "@/features/auth/state/authHint";

// Leaves for the sign-in page only once the server has ended the session. If it could not, the person is told:
// a page that looks signed out while the session lives on would be a trap on a shared computer.
async function endWith(call: Promise<{ error: { message?: string } | null }>): Promise<{ error: string | null }> {
  const { error } = await call;
  if (error) return { error: error.message ?? "You are still signed in. Please try again." };
  clearAuthHint();
  window.location.href = "/sign-in";
  return { error: null };
}

export const signOut = () => endWith(authClient.signOut());

export const signOutAllDevices = () => endWith(authClient.revokeSessions());
