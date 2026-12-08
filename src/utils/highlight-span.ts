/**
 * When a contributions highlight merged, to the month, in one place so the
 * page and its markdown twin print the same words.
 *
 * @module
 */
import type { Locale } from "@i18n/config";
import type { useTranslations } from "@i18n/utils";

type Translate = ReturnType<typeof useTranslations>;

/**
 * "Nov 2026", or "Oct to Dec 2026" when the merges span months ("Sep 2025
 * to Feb 2026" across years).
 *
 * @param from - ISO time of the first merge.
 * @param to - ISO time of the last merge.
 * @param locale - The page's locale.
 * @param t - Translator of that locale.
 * @returns The span, or null when nothing merged.
 */
export function mergedSpan(
  from: string | null | undefined,
  to: string | null | undefined,
  locale: Locale,
  t: Translate,
): string | null {
  if (!from || !to) return null;
  const monthYear = new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const a = new Date(from);
  const b = new Date(to);
  const last = monthYear.format(b);
  if (monthYear.format(a) === last) return last;
  const first =
    a.getUTCFullYear() === b.getUTCFullYear()
      ? new Intl.DateTimeFormat(locale, {
          month: "short",
          timeZone: "UTC",
        }).format(a)
      : monthYear.format(a);
  return t("pages.projectsContributions.highlightMergedSpan", {
    from: first,
    to: last,
  });
}

/** How many highlights the page shows as cards. */
export const HIGHLIGHT_CARDS = 8;

/**
 * The highlights the page and its twin show, in order: the curated list,
 * without one that has nothing merged (a declined change is not upstream
 * code), up to {@link HIGHLIGHT_CARDS}. A dataset written before the merged
 * count existed shows every entry, as it did then.
 *
 * @param highlights - The dataset's highlights.
 * @returns The ones to show.
 */
export function shownHighlights<T extends { merged?: number | null }>(
  highlights: readonly T[],
): T[] {
  return highlights
    .filter((h) => (h.merged ?? 1) > 0)
    .slice(0, HIGHLIGHT_CARDS);
}
