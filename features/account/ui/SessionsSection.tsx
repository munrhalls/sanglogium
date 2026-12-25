"use client";

import { useState } from "react";
import { signOut, signOutAllDevices } from "@/features/auth";
import { FormMessage } from "@/platform/design/ui/FormMessage";

export default function SessionsSection() {
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setError((await signOut()).error);
  }

  async function handleSignOutAllDevices() {
    setError((await signOutAllDevices()).error);
  }

  return (
    <section>
      <h2 className="type-section-sub mb-4">Session Management</h2>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="space-y-3 max-w-[440px]">
        <button
          type="button"
          onClick={handleSignOut}
          className="btn-secondary w-full py-3"
        >
          Sign Out
        </button>
        <button
          type="button"
          onClick={handleSignOutAllDevices}
          className="btn-secondary w-full py-3"
        >
          Sign Out All Devices
        </button>
      </div>
    </section>
  );
}
