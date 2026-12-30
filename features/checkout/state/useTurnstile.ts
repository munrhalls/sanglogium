"use client";

import { useCallback, useEffect, useRef } from "react";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_WAIT_MS = 10_000;

type Turnstile = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: "dark";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    }
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

// Cloudflare's script, added to the page once. A failed load can be tried again.
let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Turnstile did not load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

type CheckAnswer = { token: string } | { token: null; reason: "blocked" | "unanswered" };

// The widget drawn into containerRef. A token is single-use: reset() after sending one.
export function useTurnstile(siteKey: string) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef("");
  const waiting = useRef<((token: string) => void) | null>(null);

  // Draws the widget once. getToken calls it again when the first load failed.
  const draw = useCallback(async () => {
    const turnstile = await loadTurnstile();
    if (widgetId.current || !containerRef.current) return;
    widgetId.current = turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme: "dark",
      callback: (next) => {
        token.current = next;
        waiting.current?.(next);
      },
      "expired-callback": () => {
        token.current = "";
      },
      "error-callback": () => {
        token.current = "";
      },
    });
  }, [siteKey]);

  useEffect(() => {
    draw().catch((error) => console.error(error));
    return () => {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      token.current = "";
    };
  }, [draw]);

  const reset = useCallback(() => {
    token.current = "";
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  // A check started without a connection hangs and says nothing: start it again once the connection is back.
  useEffect(() => {
    const restart = () => {
      if (!token.current) reset();
    };
    window.addEventListener("online", restart);
    return () => window.removeEventListener("online", restart);
  }, [reset]);

  // The token as soon as there is one: the check may still be running when the buyer presses Pay.
  const getToken = useCallback(
    () =>
      new Promise<CheckAnswer>((resolve) => {
        if (token.current) {
          resolve({ token: token.current });
          return;
        }
        const finish = (answer: CheckAnswer) => {
          clearTimeout(timer);
          waiting.current = null;
          resolve(answer);
        };
        const timer = setTimeout(() => {
          finish({ token: null, reason: widgetId.current ? "unanswered" : "blocked" });
          reset(); // It may hang: the next press gets a fresh one.
        }, TOKEN_WAIT_MS);
        waiting.current = (next) => finish({ token: next });
        draw().catch(() => finish({ token: null, reason: "blocked" }));
      }),
    [draw, reset]
  );

  return { containerRef, getToken, reset };
}
