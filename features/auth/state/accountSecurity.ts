"use client";

import { authClient } from "./authClient";

// error: what to tell the person, or null when it is done.
// A change that needs a recent sign-in leads to the sign-in page by itself (adapters/better-auth/client.ts).
type Answer = Promise<{ error: string | null }>;

function answer(result: { error: { message?: string } | null }): { error: string | null } {
  return { error: result.error ? result.error.message ?? "This did not work. Please try again." : null };
}

export async function changePassword(input: { currentPassword: string; newPassword: string }): Answer {
  return answer(await authClient.changePassword({ ...input, revokeOtherSessions: true }));
}

export async function changeEmail(newEmail: string): Answer {
  return answer(await authClient.changeEmail({ newEmail, callbackURL: "/account?emailChanged=true" }));
}

// Without a password: an account that signs in with Google only. Both kinds are confirmed by a link sent to the inbox.
export async function deleteAccount(password?: string): Answer {
  return answer(await authClient.deleteUser({ password, callbackURL: "/sign-in?notice=deleted" }));
}

// Better Auth refuses it when Google is the account's only way in, or when the sign-in is not recent.
export async function removeGoogleSignIn(): Answer {
  return answer(await authClient.unlinkAccount({ providerId: "google" }));
}

export function useIsSignedIn(): boolean {
  const { data } = authClient.useSession();
  return !!data?.session;
}
