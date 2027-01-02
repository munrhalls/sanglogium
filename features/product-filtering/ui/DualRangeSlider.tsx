"use client";

const TRACK_ACTIVE_FILL = "#D4AF37"; // accent-500
const TRACK_REST = "#4A4948"; // secondary-700

const THUMB_CLASSES =
  "price-range-input pointer-events-none absolute left-0 right-0 top-1/2 h-6 w-full -translate-y-1/2 cursor-pointer appearance-none bg-transparent " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 " +
  // The thumb and input share a 24px height. A transparent border keeps
  // the visible disc at 12px while the full thumb accepts a drag.
  "[&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:bg-transparent " +
  // NB: the -webkit-appearance:none reset + border-radius the WebKit thumb needs
  // to render as a disc lives in globals.css (.price-range-input) — Tailwind v3
  // emits only unprefixed `appearance` and won't compile that on this pseudo.
  "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:box-border [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[6px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-transparent [&::-webkit-slider-thumb]:bg-clip-padding [&::-webkit-slider-thumb]:bg-accent-500" +
  // Firefox centres ::-moz-range-thumb on ::-moz-range-track automatically.
  "[&::-moz-range-track]:h-full [&::-moz-range-track]:bg-transparent " +
  "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:cursor-grab [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[6px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-transparent [&::-moz-range-thumb]:bg-clip-padding [&::-moz-range-thumb]:bg-accent-500";

export function DualRangeSlider({
  min,
  max,
  step,
  name,
  minValue,
  maxValue,
  minLabel,
  maxLabel,
  onChangeMin,
  onChangeMax,
  maxDisabled = false,
}: {
  min: number;
  max: number;
  step: number;
  /** The control's name; each thumb is named "Minimum <name>" and "Maximum <name>". */
  name: string;
  minValue: number;
  maxValue: number;
  minLabel: string;
  maxLabel: string;
  onChangeMin: (value: number) => void;
  onChangeMax: (value: number) => void;
  /** Premium tier active: the max handle is frozen and greyed, the track fill
   *  runs the full width, and only the minimum handle stays draggable. */
  maxDisabled?: boolean;
}) {
  const span = max > min ? max - min : 1;
  const startPercent = ((minValue - min) / span) * 100;
  const endPercent = maxDisabled ? 100 : ((maxValue - min) / span) * 100;

  return (
    <div className="flex flex-col gap-1">
      <div className="relative isolate h-6">
        <div
          className="rounded-full absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2"
          style={{
            background: `linear-gradient(to right, ${TRACK_REST} 0%, ${TRACK_REST} ${startPercent}%, ${TRACK_ACTIVE_FILL} ${startPercent}%, ${TRACK_ACTIVE_FILL} ${endPercent}%, ${TRACK_REST} ${endPercent}%, ${TRACK_REST} 100%)`,
          }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={minValue}
          aria-label={`Minimum ${name}`}
          aria-valuetext={minLabel}
          onChange={(event) => onChangeMin(Math.min(Number(event.target.value), maxValue))}
          // Where both thumbs lie on each other near the right end, only the minimum can still move, so there it lies on top.
          className={`${THUMB_CLASSES}${startPercent > 50 ? " z-10" : ""}`}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={maxValue}
          aria-label={`Maximum ${name}`}
          aria-valuetext={maxLabel}
          disabled={maxDisabled}
          title={
            maxDisabled
              ? "Set by the premium tier — untick it to use the slider maximum"
              : undefined
          }
          onChange={(event) => onChangeMax(Math.max(Number(event.target.value), minValue))}
          className={`${THUMB_CLASSES}${
            maxDisabled
              ? " cursor-not-allowed opacity-40 [&::-webkit-slider-thumb]:cursor-not-allowed [&::-moz-range-thumb]:cursor-not-allowed"
              : ""
          }`}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="type-caption text-text-caption">{minLabel}</span>
        <span className="type-caption text-text-caption">{maxLabel}</span>
      </div>
    </div>
  );
}
