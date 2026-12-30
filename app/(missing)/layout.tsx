import "@/app/globals.css";
import { cn } from "@/platform/utils/tailwind";
import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import { StoreShellView } from "@/features/shell/server";
import { getCatalogueForNavigation } from "@/features/catalogue/server";
import { AuthHintScript } from "@/features/auth";

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

export const metadata: Metadata = { title: "Page not found — Sang Logium", icons: { icon: "/images/icon.svg", apple: "/images/apple-icon.png" } };

// The store's frame around an address that leads nowhere.
export default function MissingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={cn(montserrat.variable, "antialiased")} suppressHydrationWarning>
      <head>
        <AuthHintScript />
      </head>
      <body
        suppressHydrationWarning
        className={cn(
          "flex h-dvh w-full flex-col overflow-hidden",
          "bg-brand-800 font-sans text-brand-100",
          "selection:bg-brand-accent-600 selection:text-brand-800"
        )}
      >
        <StoreShellView catalogueDataRaw={{ catalogue: getCatalogueForNavigation() }}>{children}</StoreShellView>
      </body>
    </html>
  );
}
