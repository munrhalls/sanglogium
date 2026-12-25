import "@/app/globals.css";
import { Montserrat } from "next/font/google";

const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

// The body scrolls: globals.css stops the page itself from scrolling.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} antialiased`}>
      <body className="h-dvh overflow-y-auto bg-brand-800 font-sans text-brand-100">{children}</body>
    </html>
  );
}
