import Link from "next/link";
import { BrandLogo } from "@/features/shell";
import { cn } from "@/platform/utils/tailwind";

const PLACES = [
  { href: "/manager", label: "Orders" },
  { href: "/manager/stock", label: "Stock" },
  { href: "/manager/analytics", label: "Analytics" },
];

const PLACE = "flex min-h-11 items-center border-b-2 text-sm font-medium";

// The frame of every admin page. title: the label of the page's place in the menu.
// It sets the tab's title itself: a title in `metadata` would also stand over a stranger's "page not found".
export function AdminShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <title>{`${title} · Sang Logium admin`}</title>
      <header className="border-b border-border-secondary bg-brand-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 px-4">
          <BrandLogo />
          <nav aria-label="Admin" className="flex flex-wrap gap-x-6">
            {PLACES.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={label === title ? "page" : undefined}
                className={cn(PLACE, label === title ? "border-brand-400 text-brand-400" : "border-transparent text-text-secondary hover:text-brand-400")}
              >
                {label}
              </Link>
            ))}
            {/* Products, prices and texts are edited in Sanity's own studio. */}
            <a href="https://sanglogium.sanity.studio" target="_blank" rel="noreferrer" className={cn(PLACE, "border-transparent text-text-secondary hover:text-brand-400")}>
              Products ↗
            </a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-32 pt-8">
        <h1 className="type-section-sub">{title}</h1>
        {children}
      </main>
    </>
  );
}
