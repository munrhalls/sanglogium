"use client";
import { cn } from "@/platform/utils/tailwind";
import Link from "next/link";
import type { NavigationItem } from "@/features/catalogue/core/rules/catalogue";
import { useNavContext } from "@/features/catalogue/state/useNavContext";

type CatalogueSection = NavigationItem["sections"][number];

interface DetailSectionProps {
  section: CatalogueSection;
}

export default function DetailSection({
  section,
}: DetailSectionProps) {
  const { closeMenu, replaceHistory } = useNavContext();
  return (
    <div
      className={cn(
        "translate-y-2 opacity-0",

        "transition-[opacity,transform] delay-0 duration-300 ease-in",
        "group-data-[active=true]/animation-settle:translate-y-0 group-data-[active=true]/animation-settle:opacity-100 group-data-[active=true]/animation-settle:delay-150"
      )}
    >
      <h3
        className={cn(
          "mx-auto mb-1.5 uppercase md:mb-3.5 lg:mb-4",
          "xs:max-w-[320px] max-w-[280px] text-h4",
          "text-brand-400",
          "sm:max-w-sm sm:text-h3"
        )}
      >
        {section.title}
      </h3>

      {/* The links carry the spacing themselves, so the whole row can be tapped: 44px on phones, 40px from lg. */}
      <ul className="-mb-2.5 pl-2 lg:-mb-2">
        {section.links.map((link, linkIdx) => (
          <li
            key={link.slug}
            style={{ "--index": linkIdx } as React.CSSProperties}
            className={cn(
              "translate-y-2 opacity-0",
              "transition-[opacity,transform] delay-0 duration-300 ease-in",
              "group-data-[active=true]/animation-settle:translate-y-0 group-data-[active=true]/animation-settle:opacity-100",
              "group-data-[active=true]/animation-settle:[transition-delay:calc(150ms+(var(--index)*100ms))]"
            )}
          >
            <Link
              href={link.url}
              replace={replaceHistory}
              onClick={closeMenu}
              className={cn(
                "block py-2.5 pl-2 text-body text-secondary-300 lg:py-2",
                "transition-colors hover:text-brand-200 active:text-brand-400"
              )}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
