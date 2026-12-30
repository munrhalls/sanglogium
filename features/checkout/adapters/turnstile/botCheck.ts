import "server-only";
import type { BotCheck } from "@/features/checkout/core/ports";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Fails closed: no secret, no token or no clear yes means no.
export function createBotCheck(secret: string, remoteIp: string | null): BotCheck {
  return {
    async verify(token) {
      if (!secret || !token) return false;
      const form = new URLSearchParams({ secret, response: token });
      if (remoteIp) form.set("remoteip", remoteIp);
      try {
        const res = await fetch(SITEVERIFY_URL, { method: "POST", body: form });
        const data = (await res.json()) as { success?: unknown };
        return data.success === true;
      } catch {
        return false;
      }
    },
  };
}
