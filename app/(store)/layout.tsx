import "./../globals.css";
import "@/platform/utils/suppressWarnings";
import { cn } from "@/platform/utils/tailwind";
import type { Metadata } from "next";
import { Montserrat } from "next/font/google";

// Global Components
import { StoreShellView } from "@/features/shell/server";
import { getCatalogueForNavigation } from "@/features/catalogue/server";
import { AuthHintScript } from "@/features/auth";

const siteJsonLd = JSON.stringify([
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Sang Logium",
    url: "https://sanglogium.com",
    contactPoint: {
      "@type": "ContactPoint",
      email: "support@sanglogium.com",
      contactType: "customer service",
    },
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Sang Logium",
    url: "https://sanglogium.com",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: "https://sanglogium.com/search?q={search_term_string}",
      },
      "query-input": "required name=search_term_string",
    },
  },
]).replace(/</g, "\\u003c");

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

const siteUrl = "https://sanglogium.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  icons: { icon: "/images/icon.svg", apple: "/images/apple-icon.png" },
  title: "Sang Logium Audio Shop",

  description:
    "Sang Logium is a premium audio shop selling curated headphones, in-ear monitors, and audio electronics.",
  openGraph: {
    siteName: "Sang Logium",
    type: "website",
    url: siteUrl,
    images: ["/images/share.jpg"],
  },
  twitter: { card: "summary_large_image" },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Get catalogue data from pre-built VFS
  const catalogueDataRaw = { catalogue: getCatalogueForNavigation() };

  return (
    <html lang="en" className={cn(montserrat.variable, "antialiased")} suppressHydrationWarning>
      <head>
        <AuthHintScript />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: siteJsonLd }} />
        {/* Performance: Preconnect to Sanity CDN for faster image loading */}
        <link rel="preconnect" href="https://cdn.sanity.io" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://cdn.sanity.io" />
      </head>
      <body
        suppressHydrationWarning
        className={cn(
          "flex h-dvh w-full flex-col overflow-hidden",
          "bg-brand-800 font-sans text-brand-100",
          "selection:bg-brand-accent-600 selection:text-brand-800"
        )}
      >
        <StoreShellView catalogueDataRaw={catalogueDataRaw}>{children}</StoreShellView>
      </body>
    </html>
  );
}
