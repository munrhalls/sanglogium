import "@/app/globals.css";
import type { Metadata } from "next";
import { Montserrat } from "next/font/google";

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

// What a shared link to the demo shows.
export const metadata: Metadata = {
  metadataBase: new URL("https://sanglogium.com"),
  icons: { icon: "/images/icon.svg", apple: "/images/apple-icon.png" },
  description: "The shop owner's side of Sang Logium on made-up orders: orders to send, stock counts and sales.",
  openGraph: { siteName: "Sang Logium", type: "website", images: ["/images/share.jpg"] },
  twitter: { card: "summary_large_image" },
};

// The public demo of the owner's panel. Outside (admin), where every page must check the owner first.
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} antialiased`}>
      {/* globals.css keeps html and body from scrolling; here the body scrolls. */}
      <body className="block h-dvh overflow-y-auto bg-brand-800 font-sans text-brand-100">{children}</body>
    </html>
  );
}
