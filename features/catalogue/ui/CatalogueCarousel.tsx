"use client";

import { Carousel } from "@/platform/design/ui/carousel/CarouselRoot";
import { CarouselTrack } from "@/platform/design/ui/carousel/CarouselTrack";
import { CarouselSlide } from "@/platform/design/ui/carousel/CarouselSlide";
import { useCarousel } from "@/platform/design/ui/carousel/CarouselContext";

import { CategoryPanel } from "./CategoryPanel";
import { NavContext } from "@/features/catalogue/state/useNavContext";
import type { NavigationItem } from "@/features/catalogue/core/rules/catalogue";

import { cn } from "@/platform/utils/tailwind";

interface CatalogueCarouselProps {
  catalogueDataRaw: { catalogue: NavigationItem[] };
}

// The open phone menu is its own history entry (?drawer=catalogue).
const PHONE_MENU = { closeMenu: () => {}, replaceHistory: true };

// Only the category on screen takes focus: focusing a link off screen would drag the menu sideways.
function CategorySlides({ items }: { items: NavigationItem[] }) {
  const activeIndex = useCarousel()?.activeIndex ?? 0;

  return (
    <>
      {items.map((item, index) => (
        <CarouselSlide
          key={item.id}
          className="group/animation-settle flex h-full min-w-full flex-1 flex-col"
        >
          <div
            inert={index !== activeIndex}
            className={cn(
              "duration-450 h-full w-full flex-1 opacity-15 transition-all ease-in-out will-change-transform",
              "flex flex-col group-data-[active=true]/animation-settle:opacity-100"
            )}
          >
            <CategoryPanel data={item} />
          </div>
        </CarouselSlide>
      ))}
    </>
  );
}

export default function CatalogueCarousel({ catalogueDataRaw }: CatalogueCarouselProps) {
  const catalogueData: NavigationItem[] = catalogueDataRaw.catalogue;

  return (
    <NavContext.Provider value={PHONE_MENU}>
      <nav
        aria-label="Catalogue Navigation"
        className="flex h-full w-full flex-col"
      >
        <Carousel itemsCount={catalogueData.length}>
          {/* No touch-pan-x or overflow-x-auto here: CarouselTrack turns its own swipe off when it sees them. */}
          <CarouselTrack className="landscape:h-full rounded-none">
            <CategorySlides items={catalogueData} />
          </CarouselTrack>
        </Carousel>
      </nav>
    </NavContext.Provider>
  );
}
