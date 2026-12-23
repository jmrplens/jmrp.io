/**
 * The summary panel at the top of /projects/contributions/: five figures,
 * each naming the section it counts, with a second line of detail. The page
 * and its markdown twin both print what this returns, so they cannot drift.
 *
 * Every figure is counted from the lists the page prints, like the headings
 * over them (see contribution-counts.ts). GitHub Discussions had one of three
 * tiles here until 2026-12-24, while the security advisories, five screens
 * further down on a phone, had none.
 *
 * A leaf on purpose (no runtime imports), so the unit tests load it directly.
 */
import type { useTranslations } from "@i18n/utils";

/** A section of the page a figure links to, by its id. */
export type OverviewSection = "ledger" | "advisories" | "issues";

/** One figure of the panel. */
export interface OverviewFigure {
  readonly section: OverviewSection;
  readonly value: number;
  readonly label: string;
  /** The second line, in parts that should not break inside. */
  readonly notes: readonly string[];
}

/** What the panel is counted from. */
export interface OverviewInput {
  /** The ledger's entries, one per project. */
  readonly projects: readonly {
    readonly platform: "github" | "gitlab";
    readonly merged: number;
    readonly open: number;
  }[];
  readonly issues: {
    readonly total: number;
    readonly open: number;
    readonly closed: number;
    readonly projects: number;
  };
  readonly advisories: {
    readonly published: number;
    readonly pending: number;
    /** Published ones per severity, most severe first, already localized. */
    readonly severities: readonly {
      readonly name: string;
      readonly count: number;
    }[];
  };
  /** Projects with merged code per main language, most projects first. */
  readonly languages: readonly (readonly [string, number])[];
}

type Translate = ReturnType<typeof useTranslations>;

const NS = "pages.projectsContributions";

/** Languages the panel names before it counts the rest. */
const NAMED_LANGUAGES = 2;

/**
 * Builds the panel's figures. Pure. The advisories one is left out when none
 * is published or pending, as its section is.
 *
 * @param input - The page's lists, counted.
 * @param t - The page's translator.
 * @param format - Localized number formatting.
 * @returns The figures, in display order.
 */
export function contributionsOverview(
  input: OverviewInput,
  t: Translate,
  format: (value: number) => string,
): OverviewFigure[] {
  const { projects, issues, advisories, languages } = input;
  const counted = (
    key: "overviewInProjects" | "overviewProjects" | "overviewMoreLanguages",
    count: number,
  ): string =>
    t(`${NS}.${key}${count === 1 ? "One" : ""}`, { count: format(count) });

  let merged = 0;
  let mergedOnGitlab = 0;
  let open = 0;
  for (const project of projects) {
    merged += project.merged;
    open += project.open;
    if (project.platform === "gitlab") mergedOnGitlab += project.merged;
  }
  const mergedOnGithub = merged - mergedOnGitlab;
  const moreLanguages = languages.length - NAMED_LANGUAGES;

  const figures: OverviewFigure[] = [
    {
      section: "ledger",
      value: merged,
      label: t("pages.projects.upstream.tileCodeMerged"),
      notes: [
        ...(mergedOnGitlab > 0
          ? [t(`${NS}.overviewOnGitlab`, { count: format(mergedOnGitlab) })]
          : []),
        ...(mergedOnGithub > 0
          ? [t(`${NS}.overviewOnGithub`, { count: format(mergedOnGithub) })]
          : []),
      ],
    },
    {
      section: "ledger",
      value: open,
      label: t("pages.projects.upstream.tilePrOpen"),
      notes:
        open > 0
          ? [
              counted(
                "overviewInProjects",
                projects.filter((project) => project.open > 0).length,
              ),
            ]
          : [],
    },
  ];
  if (advisories.published > 0 || advisories.pending > 0) {
    const severities = advisories.severities
      .map(({ name, count }) => `${format(count)} ${name.toLowerCase()}`)
      .join(", ");
    figures.push({
      section: "advisories",
      value: advisories.published,
      label: t(
        `${NS}.overviewAdvisories${advisories.published === 1 ? "One" : ""}`,
      ),
      notes: [
        ...(severities ? [severities] : []),
        ...(advisories.pending > 0
          ? [t(`${NS}.overviewInTriage`, { count: format(advisories.pending) })]
          : []),
      ],
    });
  }
  figures.push(
    {
      section: "issues",
      value: issues.total,
      label: t(`${NS}.overviewIssues`),
      notes: [
        t(`${NS}.overviewIssuesState`, {
          open: format(issues.open),
          closed: format(issues.closed),
        }),
        counted("overviewProjects", issues.projects),
      ],
    },
    {
      section: "ledger",
      value: projects.filter((project) => project.merged > 0).length,
      label: t("pages.projects.upstream.tileCodeUpstreams"),
      notes: [
        ...languages
          .slice(0, NAMED_LANGUAGES)
          .map(([language, count]) => `${language} ${format(count)}`),
        ...(moreLanguages > 0
          ? [counted("overviewMoreLanguages", moreLanguages)]
          : []),
      ],
    },
  );
  return figures;
}
