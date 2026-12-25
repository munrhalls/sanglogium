"use client";

import "./globals.css";
import { useEffect } from "react";
import { Montserrat } from "next/font/google";
import { ErrorPanel } from "@/platform/design/ui/ErrorPanel";

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

// The last resort: the page frame itself failed, so this page brings its own.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Page frame error:", error);
  }, [error]);

  return (
    <html lang="en" className={`${montserrat.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col justify-center bg-brand-800 font-sans text-brand-100">
        <ErrorPanel message="The shop could not load. Please try again in a moment." />
      </body>
    </html>
  );
}
