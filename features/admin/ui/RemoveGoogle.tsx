"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { removeGoogleSignIn } from "@/features/auth";

export function RemoveGoogle() {
  const [failed, setFailed] = useState(false);
  const [busy, startRemoving] = useTransition();
  const remove = () => {
    if (busy) return;
    startRemoving(async () => {
      const removed = await removeGoogleSignIn().then(({ error }) => !error, () => false);
      if (removed) window.location.reload();
      else setFailed(true);
    });
  };

  return (
    <>
      <p className="type-body mt-4">This account can also sign in with Google, which skips the two-factor code. Remove Google sign-in to open this page.</p>
      <button type="button" onClick={remove} aria-disabled={busy} className="btn-primary mt-6 px-6 py-3 aria-disabled:opacity-40">
        {busy ? "Removing…" : "Remove Google sign-in"}
      </button>
      {failed && (
        <p role="alert" className="type-body mt-4 text-warning-500">
          That did not work.{" "}
          <Link href="/sign-in?returnTo=%2Fmanager" className="underline">
            Sign in again
          </Link>
          , then try within 5 minutes.
        </p>
      )}
    </>
  );
}
