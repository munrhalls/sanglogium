// "Żółć" becomes "zolc": lower case, accents dropped (the Polish ł has no separate accent, so it is named).
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

// Does the text hold every word of the query, capitals and accents aside?
export function textHolds(text: string, query: string): boolean {
  const inPlain = plain(text);
  return plain(query).split(/\s+/).every((word) => inPlain.includes(word));
}
