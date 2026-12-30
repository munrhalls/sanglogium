import "@/app/globals.css";
import { Montserrat } from "next/font/google";

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

// The public demo of the owner's panel. Outside (admin), where every page must check the owner first.
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} antialiased`}>
      {/* globals.css keeps html and body from scrolling; here the body scrolls. */}
      <body className="block h-dvh overflow-y-auto bg-brand-800 font-sans text-brand-100">{children}</body>
    </html>
  );
}
