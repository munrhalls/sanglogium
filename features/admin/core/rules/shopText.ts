const clock = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });

// A moment on the shop's clock: "24 Dec 2026, 21:05".
export const shopTime = (at: number): string => clock.format(at);

const countries = new Intl.DisplayNames(["en"], { type: "region" });

// "DE" becomes "Germany". The checkout keeps whatever country the browser sent; one that is no country code stays as it came.
export function countryName(code: string): string {
  try {
    return countries.of(code) ?? code;
  } catch {
    return code;
  }
}
