# shell

Next in this group: [homepage](../homepage/README.md)

**Index.** Store chrome: header, footer, drawers, content layout. Mechanism: [vertical-space-lg-touch](../vertical-space-lg-touch.md). Code: [features/shell](../../../features/shell/).

- The first Tab stop is a "Skip to content" link to `<main id="main">` (`ui/SkipLink.tsx`). It moves the focus without changing the address.
- The header's category menu and account menu close through `platform/utils/useDismiss.ts`: on a press or a focus elsewhere, on Back or Forward, and on Escape.
- The phone menu (`state/useDrawer.ts`) keeps the search sheet's history rule: opening pushes `?drawer=catalogue`, closing pops it, and a link inside replaces it, so Back never reopens the menu. From 1024px wide it closes, because the header has its own category menu there.
- The store scrolls inside `<main>`, not in the window. `ui/ScrollMemory.tsx` therefore returns Back and Forward to the spot where a page was left, and opens every new page at its top.
