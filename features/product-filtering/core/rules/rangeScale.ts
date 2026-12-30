import { CENTS_PATH } from '@/features/product-filtering/core/rules/formatRangeValue';

// The scale a range's slider moves on: the step, and the two ends set outwards onto a step. A slider stops only on steps counted from its low end,
// so an end that lies between two steps can never be reached and the product on it would be lost. A price (in cents) moves by 1 PLN, a range between whole numbers by 1,
// any other by 0.1, the precision it is shown in.

// The rounding to six decimals takes out the noise of dividing and multiplying by 0.1 (1.1 / 0.1 is 11.000000000000002).
const exact = (value: number) => Number(value.toFixed(6));

export function rangeScale(path: string, span: { min: number; max: number }): { min: number; max: number; step: number } {
  const step = path === CENTS_PATH ? 100 : Number.isInteger(span.min) && Number.isInteger(span.max) ? 1 : 0.1;
  return {
    min: exact(Math.floor(exact(span.min / step)) * step),
    max: exact(Math.ceil(exact(span.max / step)) * step),
    step,
  };
}
