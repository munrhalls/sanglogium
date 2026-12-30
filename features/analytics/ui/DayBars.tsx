const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (day: string) => dayFormat.format(Date.parse(`${day}T12:00:00Z`));

export function DayBars({ title, bars }: { title: string; bars: { day: string; value: number; text: string }[] }) {
  const largest = Math.max(0, ...bars.map((b) => b.value));
  const top = bars.find((b) => b.value === largest);
  const rest = largest > 0 && top ? ` · highest: ${top.text}` : bars.every((b) => b.value === 0) ? " · nothing yet" : "";
  return (
    <figure className="mt-6">
      <figcaption className="text-sm">
        <strong>{title}</strong>
        {rest}
      </figcaption>
      <svg
        role="img"
        aria-label={`${title}${rest}`}
        viewBox={`0 0 ${bars.length * 10} 100`}
        preserveAspectRatio="none"
        className="mt-2 h-24 w-full border-b"
      >
        {bars.map((b, i) => {
          const h = Math.max(2, (b.value / largest) * 100);
          return (
            <g key={i}>
              <title>{b.text}</title>
              <rect x={i * 10} y={0} width={10} height={100} fill="transparent" />
              {b.value > 0 && <rect x={i * 10 + 1} y={100 - h} width={8} height={h} className="fill-current" />}
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-xs opacity-70">
        <span>{bars[0] ? dayLabel(bars[0].day) : ""}</span>
        <span>today</span>
      </div>
    </figure>
  );
}
