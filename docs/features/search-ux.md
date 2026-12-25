# Search UX

How header search works and why. Read before changing anything under `features/product-search/` or `features/shell/ui/header/SearchField.tsx`.

## Surfaces

One controller, three surfaces:

| Viewport | Surface | Component |
| --- | --- | --- |
| below `sm` (phones) | visible search bar in the header (a button) that opens a full-screen sheet | `SearchBarTrigger` + `SearchSheet` |
| `sm` and up (tablet, desktop) | wide field in the header with a suggestion popup | `SearchFieldDesktop` |
| both | shared state, debounce, cache, keyboard handling | `useSearchController` |

`SearchField.tsx` only composes them. SearchField.tsx and the bottom ActionBar stay in layout and import from `@/features/product-search`; SearchField also passes `fetchSearchSuggestions` (`GET /api/search/suggestions`) into `useSearchController`. The bottom action bar's search button (`#mobile-search-trigger`) opens the same sheet through the `search` URL param (`useSearchOverlay`).

## Contracts worth not breaking

- **History.** Opening the sheet pushes one entry (`?search=true`). Closing it calls `history.back()`. Navigating from inside the sheet uses `router.replace`, so Back returns to the page the shopper was on and never reopens the sheet.
- **Keyboard.** The layout viewport does not shrink when the on-screen keyboard opens (iOS Safari, Android Chrome). `SearchSheet` sizes itself from `visualViewport` (`useVisualViewportBox`) so the sticky "See all results" row always ends above the keyboard.
- **Combobox semantics.** The input is `role="combobox"` with `aria-activedescendant`. Options are real `<a href>` elements (`role="option"`) in one `role="listbox"`, so middle-click and "open in new tab" work. `aria-controls` is only set while the listbox exists. Options are reached with the arrow keys, not Tab.
- **One input element per surface, never two visible.** Ids come from `useId`; the desktop field is `display:none` below `sm`, and the popup does not render while the sheet is open.
- **Tap targets.** Every control on phones is at least 44px. The input fills its 44px row (`h-full`) so the whole row focuses it.
- **Tablet field.** On tablets (`sm`–`lg`) the header field is a 36px bar inside a 44px hit area (same pattern as the phone trigger: the form's own padding focuses the input, and the clear button keeps a 44px hit area). From `lg` the bar is 44px in the 64px header.
- **Popup sizing.** The desktop/tablet popup is exactly as wide as its field (no min-width). While the on-screen keyboard is open (`useVisualViewportBox().keyboardOpen`), its max height is derived from the visual viewport so the sticky "See all results" row stays above the keyboard; without a keyboard it uses the plain `dvh` cap.
- **Enter follows the text.** Typing clears the highlight, and only the arrow keys set it: a pointer over an option just tints it. The URL never overwrites text the shopper is typing.
- **Failure is not emptiness.** "No products found" is said only when the catalogue was read and nothing matches. On the results page a failed read, too many searches in a minute (120 per visitor) and words with fewer than two letters or numbers each say so (`SearchResult.problem`). The suggestions route answers 503 or 429, and the popup says suggestions are unavailable. A failed answer is never cached, by the field or by the browser.
- **Mobile input attributes.** `type="search"`, `inputMode="search"`, `enterKeyHint="search"`, autocorrect/autocapitalize/spellcheck off (model names such as "HD800S" must not be "fixed"), font-size 16px (no iOS zoom on focus).

## Behaviour summary

- Below 2 characters: recent searches (removable), category shortcuts, popular searches.
- From 2 characters: live product suggestions (150ms debounce, small in-memory cache, the request for older words is cancelled, previous results stay visible while loading) with the matched text highlighted, and a trailing "See all results" option.
- Desktop shortcuts: `/` focuses the field, arrows move, Enter opens the highlighted option (or submits), Esc closes the popup, a second Esc clears the text.
- Matching (`core/rules/searchText.ts`, the popup and the results page alike): the words as typed, anywhere in a product's text, plus every product whose name, brand or SKU they name in another spelling. Spaces and symbols do not count, and each word may be only the start of one: "lcdx", "ear pads" for "Earpads", "senn hd 600".
- `/search`: new words show the skeleton at once, compact heading on phones, 44px pagination buttons, and a no-query / no-results page that offers category and popular-search links instead of a dead end.
- `/search` filters and sort: the filter panel, sheet and chips come from the filter feature (`@/features/product-filtering`), drawn over the matched products via `getFilterPanelOver`. Facet counts, the price range and the result list are computed from the same in-memory matched set by `buildSearchResult` (features/product-search/core/rules/searchResults.ts), called from `searchProductsFull`, so counts always equal results. `sort` is NOT parsed by the filter loader: valid values are `relevance` (default, absent from the URL), `price-asc`, `price-desc`, `alpha-asc`, validated in `searchProductsFull`'s result pipeline (`buildSearchResult`).

## Where things live

The folders are the slice parts of `docs/organizational-pattern.md`. Start at `server.ts` (what the page and the suggestions route call) and `state/useSearchController.ts` (what the field does).

## Checking it

Dev-server checks that matter after a change: open the sheet at 390px and 320px wide with the keyboard up, press the browser Back button from the sheet, and Tab through the popup on desktop. The visual-viewport behaviour can be simulated by overriding `window.visualViewport` in an init script; real-device confirmation on iOS Safari and Android Chrome is still worth a minute. On tablet widths (640, 744, 768, 820, 1023) check the field spacing in the header, the popup's right edge at 640, and — on a real iPad or a `visualViewport` override — the "See all results" row above the keyboard.

On `/search?q=hd` tick a brand and confirm the toolbar count equals the brand's sidebar count, `q` survives, Back undoes one step, and Clear all keeps `q`; check the Filters sheet at 390 and 744 and the sidebar at 1024, 1280 and 1920.
