import Link from "next/link";
import type { DoorFault } from "@/features/admin/core/types/adminTypes";
import { RemoveGoogle } from "./RemoveGoogle";

const WAY_IN = {
  no_password: {
    text: "This account has no password yet. Set one, then open this page again.",
    href: "/forgot-password",
    label: "Set a password",
  },
  no_two_factor: {
    text: "This account has no two-factor sign-in yet. Turn it on in your account, then open this page again.",
    href: "/account",
    label: "Open your account",
  },
  old_sign_in: {
    text: "You signed in more than an hour ago. Sign in again to go on.",
    href: "/sign-in?returnTo=%2Fmanager",
    label: "Sign in again",
  },
};

// What someone the panel keeps out sees. A stranger gets a plain "page not found".
export function ClosedDoor({ fault }: { fault: DoorFault }) {
  if (fault === "stranger") {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-2 px-4 text-center">
        <title>404: This page could not be found.</title>
        <h1 className="type-section-sub">404</h1>
        <p className="type-body">This page could not be found.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <title>One step missing · Sang Logium</title>
      <h1 className="type-section-sub">One step missing</h1>
      {fault === "google" ? (
        <RemoveGoogle />
      ) : (
        <>
          <p className="type-body mt-4">{WAY_IN[fault].text}</p>
          <Link href={WAY_IN[fault].href} className="btn-primary mt-6 inline-block px-6 py-3">
            {WAY_IN[fault].label}
          </Link>
        </>
      )}
    </main>
  );
}
