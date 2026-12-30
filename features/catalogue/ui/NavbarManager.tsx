"use client";
import React, { useCallback, useRef, useState } from "react";
import { cn } from "@/platform/utils/tailwind";
import { useDismiss } from "@/platform/utils/useDismiss";
import { NavContext } from "@/features/catalogue/state/useNavContext";
import {
  CaretDownIcon,
  HeadphonesIcon,
  WaveformIcon,
  PlugsIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";

function getCategoryIcon(label: string) {
  const l = label.toLowerCase();
  if (l.includes("headphone")) return HeadphonesIcon;
  if (l.includes("audio") || l.includes("electronic")) return WaveformIcon;
  if (l.includes("accessor")) return PlugsIcon;
  return SquaresFourIcon;
}

const panelId = (id: string) => `catalogue-panel-${id}`;

interface NavbarManagerProps {
  navLinks: { id: string; label: string }[];
  children: React.ReactNode[];
}

export default function NavbarManager({
  navLinks,
  children,
}: NavbarManagerProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [displayIndex, setDisplayIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  const isOpen = activeId !== null;
  const closeMenu = useCallback(() => setActiveId(null), []);
  const dismiss = useDismiss(rootRef, isOpen, closeMenu);

  const toggleId = (id: string) => {
    if (activeId === id) {
      closeMenu();
      return;
    }
    setActiveId(id);
    setDisplayIndex(navLinks.findIndex((link) => link.id === id));
  };

  return (
    <NavContext.Provider value={{ closeMenu }}>
      <div ref={rootRef} className="w-full">
      {/* 1. Navbar buttons */}
      <div className="flex justify-center gap-10 h-[var(--desktop-catalogue-nav-h)] items-center">
        {navLinks.map((link: { id: string; label: string }) => {
          const isActive = activeId === link.id;
          const CategoryIcon = getCategoryIcon(link.label);
          return (
            <button
              key={link.id}
              type="button"
              aria-expanded={isActive}
              aria-controls={panelId(link.id)}
              onClick={() => toggleId(link.id)}
              className={cn(
                "group flex items-center gap-2 text-xs font-medium tracking-[0.08em] uppercase transition-all duration-300 rounded-none",
                isActive
                  ? "text-brand-400"
                  : "text-secondary-100 hover:text-secondary-50"
              )}
            >
              <CategoryIcon size={14} weight="bold" />
              <span>{link.label}</span>
              <CaretDownIcon
                size={16}
                weight="bold"
                className={cn(
                  "transition-transform duration-300 ease-in-out",
                  isActive ? "rotate-180 text-brand-400" : "text-brand-500 group-hover:text-brand-300"
                )}
              />
            </button>
          );
        })}
      </div>

      {/* 2. Dropdown Viewport */}
      {/* z-[45]: below the sticky header (z-50) so the header search popup / account menu stay above an open menu; above the z-40 page overlays. */}
      {/* inert: a closed menu, or a category off screen, takes no focus. Focusing one would drag the panel sideways. */}
      <div
        inert={!isOpen}
        className={cn(
          "absolute left-0 right-0 top-[calc(var(--desktop-header-h)+var(--desktop-catalogue-nav-h))] bottom-0 z-[45] rounded-none",
          "bg-brand-700 shadow-2xl transition-[grid-template-rows,opacity] duration-300 ease-in-out grid",
          "overflow-hidden !scrollbar-none",
          isOpen ? "grid-rows-[1fr] opacity-100 border-t border-brand-500/20" : "grid-rows-[0fr] opacity-0 pointer-events-none"
        )}
      >
        <div className="min-h-0 overflow-hidden no-scrollbar">
          {/* 3. The Track */}
          <div
            className={cn(
              "flex w-full h-full no-scrollbar rounded-none",
              "transition-transform duration-500 ease-out"
            )}
            style={{
              transform: `translateX(-${displayIndex * 100}%)`
            }}
          >
            {children?.map((child: React.ReactNode, idx: number) => (
              <div
                key={navLinks[idx]?.id}
                id={panelId(navLinks[idx]?.id)}
                inert={activeId !== navLinks[idx]?.id}
                className="w-full shrink-0 group/animation-settle overflow-hidden no-scrollbar"
                data-active={activeId === navLinks[idx]?.id}
              >
                <div className="h-full overflow-hidden no-scrollbar">
                  {child}
                </div>
              </div>
            ))}
          </div>
        </div>
        {/* 4. Fixed Bottom Close Bar - Teraz jest jeden, stabilny */}
        <div className="absolute bottom-0 left-0 right-0 flex justify-center pb-8 pt-4 bg-gradient-to-t from-brand-700 via-brand-700/80 to-transparent pointer-events-none">
          <button
            type="button"
            onClick={dismiss}
            className="pointer-events-auto group flex items-center gap-2 px-6 py-2 text-[10px] tracking-[0.3em] uppercase text-brand-500 transition-colors hover:text-accent-500 rounded-none"
          >
            <span>
              Close
            </span>
            <CaretDownIcon
              size={14}
              weight="bold"
              className="rotate-180 transition-transform duration-300"
            />
          </button>
        </div>
      </div>
      </div>
    </NavContext.Provider>
  );
}
