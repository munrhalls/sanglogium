// People type their own name and address, so these go into an email as text, never as HTML.
export const asText = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
