/**
 * Decimal places for a set of figures shown side by side.
 *
 * `Intl.NumberFormat` drops trailing zeros, so one chart printed `1.5 s` next
 * to `22.4 s` and `0.83 s`, and a value measured as 2.0 would read `2 s` beside
 * `2.31 s`. Formatting every value of one figure with the same number of
 * places keeps them comparable: the places are those of the most precise value
 * the author wrote, never more than `cap`.
 */

/** Most places any figure is given by default. */
export const MAX_DECIMALS = 3;

/**
 * Decimal places a number was written with, up to `cap`.
 *
 * Reads the number arithmetically rather than through `String()`, which
 * switches to exponent notation for very small and very large values.
 *
 * @param value - The number as the author wrote it.
 * @param cap - Most places to report.
 * @returns The places needed to print `value` exactly, at most `cap`.
 */
export function fractionDigits(value: number, cap = MAX_DECIMALS): number {
  if (!Number.isFinite(value)) return 0;
  for (let places = 0; places < cap; places++) {
    const scaled = value * 10 ** places;
    if (
      Math.abs(scaled - Math.round(scaled)) <
      1e-9 * Math.max(1, Math.abs(scaled))
    )
      return places;
  }
  return cap;
}

/**
 * Places shared by every value of one figure.
 *
 * @param values - Every figure the chart prints.
 * @param cap - Most places to use.
 * @returns The places of the most precise value, at most `cap`.
 */
export function sharedDecimals(
  values: readonly number[],
  cap = MAX_DECIMALS,
): number {
  return values.reduce(
    (most, value) => Math.max(most, fractionDigits(value, cap)),
    0,
  );
}
