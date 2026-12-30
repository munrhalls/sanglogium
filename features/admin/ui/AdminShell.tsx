import Link from "next/link";
import { BrandLogo } from "@/features/shell";
import { cn } from "@/platform/utils/tailwind";

const PLACES = [
  { path: "", label: "Orders" },
  { path: "/stock", label: "Stock" },
  { path: "/analytics", label: "Analytics" },
];

const PLACE = "flex min-h-11 items-center border-b-2 text-sm font-medium";

// The frame of every admin page. title: the label of the page's place in the menu.
// It sets the tab's title itself: a title in `metadata` would also stand over a stranger's "page not found".
// demo: the public copy with made-up data, open to anyone.
export function AdminShell({ title, demo = false, children }: { title: string; demo?: boolean; children: React.ReactNode }) {
  const home = demo ? "/demo/manager" : "/manager";
  return (
    <>
      <title>{`${title} · Sang Logium admin`}</title>
      {demo && (
        <p className="bg-brand-400 px-4 py-2 text-center text-sm font-medium text-brand-900">
          Demo of the shop owner&apos;s panel. All orders, buyers and numbers are made up. Try anything: changes stay in this tab.{" "}
          <Link href="/" className="underline">
            Back to the shop
          </Link>
        </p>
      )}
      <header className="border-b border-border-secondary bg-brand-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 px-4">
          <BrandLogo />
          <nav aria-label="Admin" className="flex flex-wrap gap-x-6">
            {PLACES.map(({ path, label }) => (
              <Link
                key={label}
                href={home + path}
                aria-current={label === title ? "page" : undefined}
                className={cn(PLACE, label === title ? "border-brand-400 text-brand-400" : "border-transparent text-text-secondary hover:text-brand-400")}
              >
                {label}
              </Link>
            ))}
            {/* Products, prices and texts are edited in Sanity's own studio. */}
            {!demo && (
              <a href="https://sanglogium.sanity.studio" target="_blank" rel="noreferrer" className={cn(PLACE, "border-transparent text-text-secondary hover:text-brand-400")}>
                Products ↗
              </a>
            )}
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
