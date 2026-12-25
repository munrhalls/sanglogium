"use client";

// The plain list and a filtered one are two routes, so the first choice, and the last one removed, build the whole page anew. A part of the filter UI built at that moment
// takes over from the same part of the page that goes. Nothing is kept for later: a list opened another time starts fresh.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { usePathname } from "next/navigation";

const flags = new Set<string>();

/** An on/off state: an open sheet, an expanded list. The new page is drawn while the old one is still on screen, so it starts from what the old one holds. */
export function useKeptFlag(name: string): [boolean, (on: boolean) => void] {
  const key = `${usePathname()} ${name}`;
  const [on, setOn] = useState(() => flags.has(key));
  useLayoutEffect(() => {
    if (!on) return;
    flags.add(key);
    return () => {
      flags.delete(key);
    };
  }, [on, key]);
  return [on, setOn];
}

type Place = { scrollTop: number; control: string | null; controlTop: number };
const places = new Map<string, Place>();

// What tells one control of a part from the others: a box by its name and value, any other control by its name and the name it is read out by.
const controlKey = (control: HTMLInputElement) =>
  `${control.name} ${control.type === "checkbox" ? control.value : ""} ${control.getAttribute("aria-label") ?? ""}`.trim();

/** How far a part is scrolled and which of its controls has the focus. The returned ref goes on the part's element. */
export function useKeptPlace<T extends HTMLElement>(name: string): RefObject<T | null> {
  const key = `${usePathname()} ${name}`;
  const part = useRef<T>(null);
  useLayoutEffect(() => {
    const element = part.current;
    if (!element) return;
    const controls = () => Array.from(element.querySelectorAll<HTMLInputElement>("input, select, button"));
    const topOf = (control: Element) => control.getBoundingClientRect().top - element.getBoundingClientRect().top;

    const kept = places.get(key);
    if (kept) {
      element.scrollTop = kept.scrollTop;
      const control = kept.control ? controls().find((candidate) => controlKey(candidate) === kept.control) : undefined;
      if (control) {
        // The control in use stays under the pointer, also when the new page has fewer options above it.
        element.scrollTop += topOf(control) - kept.controlTop;
        control.focus({ preventScroll: true });
      }
    }

    return () => {
      if (element.clientHeight === 0) return; // the copy that is not on screen: the sidebar on a phone
      const focused = controls().find((candidate) => candidate === document.activeElement);
      places.set(key, { scrollTop: element.scrollTop, control: (focused && controlKey(focused)) || null, controlTop: focused ? topOf(focused) : 0 });
      setTimeout(() => places.delete(key)); // the new page has read it by then
    };
  }, [key]);
  return part;
}
