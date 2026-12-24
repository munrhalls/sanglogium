import { DIRECT, NOT_KNOWN } from "@/features/analytics/core/definitions/analyticsDefinitions";

// One site has many addresses (l.facebook.com, m.facebook.com); the owner sees one name.
const NAMED_SITES: [RegExp, string][] = [
  [/^google\.[a-z.]+$/, "google"],
  [/^com\.google\.android\.googlequicksearchbox$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)(facebook\.com|fb\.com)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "x"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "chatgpt"],
];

export function visitSource(referrer: string, utm: string, host: string): string {
  const tag = utm.trim().toLowerCase();
  if (/^[a-z0-9._-]{1,40}$/.test(tag)) return tag;
  if (referrer.trim() === "") return DIRECT;

  let site: string;
  try {
    site = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return DIRECT;
  }
  if (site === "") return DIRECT;

  const shop = host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
  if (site === shop) return NOT_KNOWN;

  for (const [pattern, name] of NAMED_SITES) {
    if (pattern.test(site)) return name;
  }
  return site.slice(0, 100);
}
