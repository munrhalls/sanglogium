// A parcel's number as the owner typed or pasted it, without its spaces and dashes; null when it can't be one, such as a link.
export function readTracking(text: string): string | null {
  const number = text.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z0-9]{8,40}$/.test(number) && /\d/.test(number) ? number : null;
}
