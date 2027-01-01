import type { SignInFacts } from "@/features/auth";
import type { DoorFault } from "@/features/admin/core/types/adminTypes";

export const OWNER_SIGN_IN_MAX_AGE_MS = 60 * 60 * 1000;

// Null: the owner may come in. Only an account on the owner list with a confirmed email learns what it lacks.
export function doorFault(facts: SignInFacts | null, owners: string[], now: number): DoorFault | null {
  if (!facts || !facts.emailVerified) return "stranger";
  const email = facts.email.trim().toLowerCase();
  if (email.length === 0 || !owners.includes(email)) return "stranger";
  if (!facts.providers.includes("credential")) return "no_password";
  // Better Auth asks for the two-factor code only after a password, so any other way in would skip it.
  if (facts.providers.some((provider) => provider !== "credential")) return "google";
  if (!facts.twoFactorEnabled) return "no_two_factor";
  if (!(now - facts.signedInAt <= OWNER_SIGN_IN_MAX_AGE_MS)) return "old_sign_in";
  return null;
}
