/**
 * The words /projects/contributions/ and its markdown twin print for a
 * published security advisory, in one place so the two cannot drift.
 *
 * @module
 */
import type { Locale } from "@i18n/config";
import { formatNumber, type useTranslations } from "@i18n/utils";

type Translate = ReturnType<typeof useTranslations>;

const SEVERITY_KEY = {
  critical: "advisorySeverityCritical",
  high: "advisorySeverityHigh",
  medium: "advisorySeverityMedium",
  low: "advisorySeverityLow",
} as const;

const CREDIT_KEY = {
  reporter: "advisoryCreditReporter",
  finder: "advisoryCreditFinder",
} as const;

/**
 * The severity in words and, when the advisory has one, its CVSS score
 * ("High · 8.8").
 *
 * @param severity - `low`, `medium`, `high` or `critical`.
 * @param cvss - CVSS base score, or null.
 * @param t - Translator of the page's locale.
 * @param locale - The page's locale (for the score's decimal separator).
 * @returns The severity label.
 */
export function advisorySeverityLabel(
  severity: string,
  cvss: number | null,
  t: Translate,
  locale: Locale,
): string {
  const key = SEVERITY_KEY[severity as keyof typeof SEVERITY_KEY];
  const level = key ? t(`pages.projectsContributions.${key}`) : severity;
  return cvss === null ? level : `${level} · ${formatNumber(cvss, locale)}`;
}

/**
 * The severity's name as it reads after a count: "1 alta", "2 medias".
 *
 * @param severity - `low`, `medium`, `high` or `critical`.
 * @param count - How many advisories have it.
 * @param t - Translator of the page's locale.
 * @returns The name, capitalized as the labels are.
 */
export function advisorySeverityCountName(
  severity: keyof typeof SEVERITY_KEY,
  count: number,
  t: Translate,
): string {
  return t(
    `pages.projectsContributions.${SEVERITY_KEY[severity]}${count === 1 ? "" : "Many"}`,
  );
}

/**
 * The owner's credit on an advisory ("credited as reporter"), or null for a
 * credit type the site has no words for.
 *
 * @param credit - GitHub's credit type.
 * @param t - Translator of the page's locale.
 * @returns The credit label, or null.
 */
export function advisoryCreditLabel(
  credit: string,
  t: Translate,
): string | null {
  const key = CREDIT_KEY[credit as keyof typeof CREDIT_KEY];
  return key ? t(`pages.projectsContributions.${key}`) : null;
}

/**
 * The line under the advisories: how many reports are not public yet, with
 * the singular form for 1.
 *
 * @param count - Reports still pending publication (above 0).
 * @param t - Translator of the page's locale.
 * @returns The sentence.
 */
export function advisoriesPendingText(count: number, t: Translate): string {
  return t(
    `pages.projectsContributions.advisoriesPending${count === 1 ? "One" : ""}`,
    { count },
  );
}
