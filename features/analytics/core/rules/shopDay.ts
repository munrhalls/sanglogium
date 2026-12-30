// The shop's day, "YYYY-MM-DD" in Poland. The Swedish locale writes dates in exactly that form.
const polishDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function shopDay(ms: number): string {
  return polishDay.format(ms);
}

// Calendar arithmetic only: noon UTC never crosses a day at a clock change.
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
