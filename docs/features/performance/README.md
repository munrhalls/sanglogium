# Removing unused browser monitoring code

The storefront loaded the Sentry browser SDK even when the build had no public DSN to send events to.
[PR #395](https://github.com/munrhalls/sanglogium/pull/395/files) gives the bundler an explicit empty value in that case
and moves the SDK import inside the configuration check. With a DSN, initialization stays synchronous so the SDK can
capture startup errors. Server instrumentation was unchanged.

## What changed in the build

Each row sums the gzip sizes of the unique modern external scripts referenced by that page’s cached HTML.
Both builds omitted the public browser DSN.

| Page | Before (bytes) | After (bytes) | Reduction |
|---|---:|---:|---:|
| Home | 357,634 | 285,283 | 20.2% |
| All products | 378,316 | 305,965 | 19.1% |
| Headphones | 379,135 | 306,781 | 19.1% |
| About | 297,804 | 225,454 | 24.3% |

The same scripts appear on multiple pages. Adding rows would overstate the saving for a visitor moving between pages.
All 44 cached documents referenced fewer compressed bytes. The compiled CSS was identical.
The comparison excludes inline scripts, later dynamic imports, browser caching and network overhead.
It cannot establish a Lighthouse score, a Core Web Vitals improvement or runtime behavior with monitoring enabled.

## How to reproduce the count

Use the GitHub Actions Build archives for [9777d943d](https://github.com/munrhalls/sanglogium/commit/9777d943d559c812f52b5d621a0a99b9b40b8461)
and [afc5bd6a0](https://github.com/munrhalls/sanglogium/commit/afc5bd6a05f6d4b454e0ac38473d7557b88f6695).
The [workflow](../../../.github/workflows/build.yml) retains artifacts for seven days.
A rebuild may differ if catalogue data or tools have changed.

1. Open each `open-next.tar`. Read the `html` field from the JSON files below `.open-next/cache/<BUILD_ID>/route-cache/APP_PAGE/<hash>/$/`.
   The rows use `index.cache`, `products.cache`, `products/headphones.cache` and `about-us.cache`.
2. Collect unique `script[src]` paths per document, skipping `nomodule`. Strip query strings and URL-decode paths.
3. For each path, read its bytes from `.open-next/assets`. Sum `len(gzip.compress(data, compresslevel=6, mtime=0))` in Python.
   The homepage referenced 24 modern files before and 23 after.

The [performance proof book](proof-book.md) covers separate page and timing questions.
