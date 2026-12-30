"use client";

import Link from "next/link";

interface ErrorPanelProps {
  message: string;
  back?: { href: string; label: string };
}

export function ErrorPanel({
  message,
  back = { href: "/", label: "Go to the homepage" },
}: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <h1 className="type-section-hed">Something went wrong</h1>
      <p className="type-body">{message}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {/* A reload, not the boundary's reset(): reset shows the same failed answer again. */}
        <button type="button" onClick={() => window.location.reload()} className="btn-primary px-6 py-3">
          Try again
        </button>
        <Link href={back.href} className="btn-secondary px-6 py-3">
          {back.label}
        </Link>
      </div>
    </div>
  );
}
