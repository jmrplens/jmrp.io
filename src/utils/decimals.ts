/**
 * Decimal places for figures shown side by side.
 *
 * `Intl.NumberFormat` drops trailing zeros, so a value measured as 2.0 read
 * `2 s` beside `2.31 s`. Formatting a pair with the same number of places
 * keeps it comparable: the places are those of the more precise value the
 * author wrote, never more than `cap`.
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
 * Places shared by a set of figures printed together.
 *
 * @param values - The figures, e.g. one row's before and after.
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
