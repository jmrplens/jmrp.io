import credlySnapshot from "@data/credly-badges.json";
import rawContributionsData from "@data/ghc/projects-contributions.json";
import { formatDate, formatNumber, useTranslations } from "@i18n/utils";
import {
  advisoriesPendingText,
  advisoryCreditLabel,
  advisorySeverityCountName,
  advisorySeverityLabel,
} from "@utils/advisory-labels";
import { listedContributionCounts } from "@utils/contribution-counts";
import {
  itemRef,
  itemUrl,
  platformOf,
  repoUrl,
} from "@utils/contribution-links";
import { contributionsOverview } from "@utils/contributions-overview";
import { diffSizeText, itemDiffSize, languageCounts } from "@utils/diff-size";
import { mergedSpan, shownHighlights } from "@utils/highlight-span";
import { getPageFaq, pageFaqLines } from "@utils/page-faq";
import {
  dependabotSentence,
  formatMergeDuration,
  githubSearchUrl,
  gitlabAwardMeaning,
  gitlabListing,
  gitlabPointsUrl,
  LEDGER_MAX_ITEMS,
  maintenanceCells,
  maintenanceRows,
} from "@utils/project-facts";
import { getProjects } from "@utils/projects";
import { getEntry } from "astro:content";

import { foldProjectName } from "../../../scripts/ghc/contributions-yaml.mjs";
import { ledgerProjects } from "../../../scripts/ghc/ledger-view.mjs";
import { OWNER as GITHUB_OWNER } from "../../../scripts/ghc/roster.mjs";
import { selectUpstreamStrip } from "../../../scripts/ghc/upstream-strip.mjs";
import { splitAnswers } from "../../components/projects/answers-lead";
import { asContributionsDataset } from "../../components/projects/dataset-types";
import { PRJ } from "../../components/projects/ssr-tokens";
import { alternateTwinUrl, documentHeader } from "../llms";
import {
  projectGroupLines,
  projectsMethodologyLines,
} from "./profile-markdown";

const contributionsData = asContributionsDataset(rawContributionsData);

/** Upstream projects the /projects/ strip shows, as `ProjectsPage.astro`. */

/**
 * Markdown twins for /projects/ (live `PRJ_*` tokens, like the homelab twin)
 * and /projects/contributions/ (100% build-time).
 *
 * ── Why /projects/ writes its own header ───────────────────────────────
 * Same reason as `homelabMarkdown`: its freshness line is a LIVE capture
 * token (`PRJ_AS_OF`), substituted at serve time by the same nginx body
 * filter that substitutes every other `PRJ_*` figure on the page (see
 * `ssr-tokens.ts`'s module doc comment). `documentHeader`'s `Updated:` line is
 * a BUILD-TIME content date and would be misleading here.
 *
 * @module
 */

/** A rendered markdown document, as lines. */
type Lines = string[];

/** "GitHub" / "GitLab" for a platform field. */
function platformName(
  platform: string | undefined,
  t: ReturnType<typeof useTranslations>,
): string {
  return platformOf(platform) === "gitlab"
    ? t("pages.projectsContributions.platformGitlab")
    : t("pages.projectsContributions.platformGithub");
}

/**
 * One ledger item's title (or a redaction notice) plus its state and timing,
 * for the ledger's bullet lines: "(merged in 6 days)", "(open, under
 * review)", "(merged, opened September 3, 2026)" when the merge time is
 * unknown. The page prints the same timing beside every item; the twin
 * used to print only the state (twin audit 2026-09-27, W4).
 */
function ledgerItemLabel(
  item: {
    redacted: boolean;
    title: string | null;
    fullName: string;
    number: number;
    state: string;
    kind: "pull_request" | "issue";
    platform?: string;
    hoursToMerge: number | null;
    landedCommit?: string | null;
    createdAt: string;
    additions?: number | null;
    deletions?: number | null;
    changedFiles?: number | null;
  },
  t: ReturnType<typeof useTranslations>,
  locale: "en" | "es",
): string {
  // A linked row, as the page links it. Since the page's JSON-LD stopped
  // restating every row (GEO audit #13, M4), this twin is the Dataset
  // distribution that carries the full inventory, so each row keeps the
  // address the graph used as its identifier. A redacted row prints no link
  // on the page either. Brackets in a title are escaped so that they cannot
  // close the link text early.
  const linkText = itemTitleLine(item).replaceAll(/[[\]]/g, String.raw`\$&`);
  const title =
    item.redacted || !item.title
      ? t("pages.projectsContributions.itemRedacted")
      : `[${linkText}](${itemUrl(item)})`;
  const size = diffSizeText(
    itemDiffSize(item),
    platformOf(item.platform),
    locale,
  )?.plain;
  const label = size ? `${title} [${size}]` : title;
  if (item.state === "merged" && item.hoursToMerge !== null) {
    const merged = t("pages.projectsContributions.mergedIn", {
      duration: formatMergeDuration(item.hoursToMerge, locale),
    });
    if (item.redacted || !item.landedCommit) return `${label} (${merged})`;
    const landed = t("pages.projectsContributions.landedAs", {
      commit: item.landedCommit.slice(0, 7),
    });
    return `${label} (${merged} [${landed}](https://github.com/${item.fullName}/commit/${item.landedCommit}))`;
  }
  const timing =
    item.state === "open"
      ? t("pages.projectsContributions.underReview")
      : t("pages.projectsContributions.openedOn", {
          date: formatDate(new Date(item.createdAt), locale),
        });
  return `${label} (${stateLabel(item.state, t)}, ${timing})`;
}

/**
 * The link to the project's listing on its platform, exactly as the page
 * prints it under an entry with more rows than it shows unfolded.
 *
 * @param project - The folded project name.
 * @param items - All of the project's items.
 * @param t - Translator.
 * @returns One markdown line.
 */
function listingLink(
  project: string,
  items: readonly { fullName: string; platform?: string }[],
  t: ReturnType<typeof useTranslations>,
): string {
  if (platformOf(items[0]?.platform) === "gitlab") {
    const listing = gitlabListing(
      items,
      contributionsData.gitlab?.username ?? "jmrp",
    );
    return `[${t("pages.projectsContributions.seeAllOnGitlab", { repo: listing.repo })}](${listing.url})`;
  }
  return `[${t("pages.projectsContributions.seeAllOnGithub", { total: items.length, project })}](${githubSearchUrl(items, GITHUB_OWNER)})`;
}

/**
 * A ledger item's state in the page's own pill words (merged/open/not
 * merged), localized and lowercased to read as a parenthetical in prose.
 */
function stateLabel(
  state: string,
  t: ReturnType<typeof useTranslations>,
): string {
  if (state === "merged")
    return t("pages.projectsContributions.itemMergedPill").toLowerCase();
  if (state === "open")
    return t("pages.projectsContributions.itemOpenPill").toLowerCase();
  return t("pages.projectsContributions.itemNotMergedPill").toLowerCase();
}

/** A "{count} merged/open" label, with the singular form for 1. */
function countLabel(
  key: "summaryMerged" | "summaryOpen" | "summaryClosed",
  count: number,
  t: ReturnType<typeof useTranslations>,
): string {
  return t(`pages.projectsContributions.${key}${count === 1 ? "One" : ""}`, {
    count,
  });
}

/** `owner/repo #number title` (`!iid` for a GitLab merge request), split out so it is never nested inside a ternary. */
function itemTitleLine(item: {
  fullName: string;
  number: number;
  title: string | null;
  kind: "pull_request" | "issue";
  platform?: string;
}): string {
  return `${item.fullName} ${itemRef(item)} ${item.title ?? ""}`;
}

/** Localized tier label ("Gold, max tier", "Silver", …) for a GitHub achievement. */
function tierLabel(
  tierName: "gold" | "silver" | "bronze" | "default",
  t: ReturnType<typeof useTranslations>,
): string {
  const keys = {
    gold: "tierGold",
    silver: "tierSilver",
    bronze: "tierBronze",
    default: "tierBase",
  } as const;
  return t(`pages.projectsContributions.${keys[tierName]}`);
}

/**
 * A button label without its trailing "→" (and the space before it); the
 * markdown link needs no arrow.
 *
 * @param label - The localized label.
 * @returns The label, arrow removed.
 */
function withoutTrailingArrow(label: string): string {
  return label.endsWith("→") ? label.slice(0, -1).trimEnd() : label;
}

/**
 * The "Contributions to other projects" section, shared by both twins where
 * their content overlaps (the live-token summary and the build-time
 * "contributed to" strip): the same data `UpstreamBlock.astro` renders on
 * the page itself.
 *
 * @param locale - Target locale.
 * @param siteUrl - Absolute site origin, for the link to the subpage.
 * @returns Markdown lines.
 */
function upstreamLines(locale: "en" | "es", siteUrl: string): Lines {
  const t = useTranslations(locale);
  const prefix = locale === "es" ? "/es" : "";

  // The page's rule (scripts/ghc/upstream-strip.mjs), printed under the
  // heading in both.
  const strip = selectUpstreamStrip(
    contributionsData.contributedTo,
    contributionsData.asOf,
  );
  const stripLines = strip.map((row) => {
    const notes = [row.language, row.stars === null ? null : `${row.stars}★`]
      .filter(Boolean)
      .join(", ");
    const meta = notes ? ` (${notes})` : "";
    return `- ${row.project}${meta}: ${repoUrl(row.repo, row.platform)}`;
  });
  // The page's "and 7 more · list as of <date>" line under the strip: without
  // it the twin read as if six projects were the whole list.
  const remaining = Math.max(
    0,
    contributionsData.contributedTo.length - strip.length,
  );
  const subpage = `${siteUrl}${prefix}/projects/contributions/`;

  return [
    `## ${t("pages.projects.upstream.heading")}`,
    "",
    t("pages.projects.upstream.intro"),
    "",
    `- ${t("pages.projects.upstream.tileCodeMerged")}: ${PRJ.upstream.codeMerged}`,
    `- ${t("pages.projects.upstream.tileCodeUpstreams")}: ${PRJ.upstream.codeUpstreams}`,
    `- ${t("pages.projects.upstream.tilePrOpen")}: ${PRJ.upstream.prOpen}`,
    "",
    `### ${t("pages.projects.upstream.contributedToTitle")}`,
    "",
    t("pages.projects.upstream.contributedToRule"),
    "",
    ...stripLines,
    ...(remaining > 0
      ? [
          "",
          t("pages.projects.upstream.andMore", {
            count: remaining,
            date: formatDate(new Date(contributionsData.asOf), locale),
          }),
        ]
      : []),
    "",
    t("pages.projects.upstream.liveLabel", { time: PRJ.asOf }),
    "",
    // The page's button to the subpage, which the twin only named inside an
    // HTML comment (twin audit 2026-09-27, W1).
    `[${withoutTrailingArrow(t("pages.projects.upstream.subpageLink"))}](${subpage})`,
    "",
  ];
}

/**
 * The activity band at the top of /projects/: four live figures and their
 * capture time, as the page prints them.
 *
 * @param locale - Target locale.
 * @returns Markdown lines.
 */
function activityBandLines(locale: "en" | "es"): Lines {
  const t = useTranslations(locale);
  return [
    `## ${t("pages.projects.activity.regionLabel")}`,
    "",
    `- ${t("pages.projects.activity.releases90d")}: ${PRJ.activity.releases90d}`,
    `- ${t("pages.projects.activity.stars30d")}: ${PRJ.activity.stars30d}`,
    `- ${t("pages.projects.activity.activeDays")}: ${PRJ.activity.activeDays}`,
    `- ${t("pages.projects.activity.streak")}: ${PRJ.activity.streak}`,
    "",
    t("pages.projects.activity.liveLabel", { time: PRJ.asOf }),
    "",
  ];
}

/**
 * "How I maintain the projects": the page's table, as a markdown table with
 * the same columns and cell texts, plus the Dependabot sentence under it
 * (twin audit 2026-09-27, W2).
 *
 * @param locale - Target locale.
 * @returns Markdown lines.
 */
async function maintenanceLines(locale: "en" | "es"): Promise<Lines> {
  const t = useTranslations(locale);
  const nameById = new Map((await getProjects()).map((p) => [p.id, p.name]));
  const rows = maintenanceRows(contributionsData.maintenance, nameById);
  if (rows.length === 0) return [];
  const sentence = dependabotSentence(contributionsData.dependabot, locale);
  const cols = [
    t("pages.projects.maintenance.colProject"),
    t("pages.projects.maintenance.colCiOn"),
    t("pages.projects.maintenance.colCiJobs"),
    t("pages.projects.maintenance.colPassRate"),
    t("pages.projects.maintenance.colCodeQl"),
  ];
  return [
    `## ${t("pages.projects.maintenance.heading")}`,
    "",
    `| ${cols.join(" | ")} |`,
    `| ${cols.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => {
      const c = maintenanceCells(row, locale);
      return `| ${row.projectName} | ${c.ciOn} | ${c.jobs} | ${c.passRate} | ${c.codeQl} |`;
    }),
    "",
    ...(sentence ? [sentence, ""] : []),
  ];
}

/**
 * The page's support section, when the author publishes a funding link.
 *
 * @param locale - Target locale.
 * @returns Markdown lines.
 */
async function supportLines(locale: "en" | "es"): Promise<Lines> {
  const t = useTranslations(locale);
  const about = await getEntry("profile", "about");
  const funding = about?.data.type === "about" ? about.data.person.funding : [];
  if (funding.length === 0) return [];
  return [
    `## ${t("pages.projects.supportHeading")}`,
    "",
    t("pages.projects.supportIntro"),
    "",
    ...funding.map((route) => `- ${route.label[locale]}: ${route.url}`),
    "",
  ];
}

/**
 * `/projects/index.md` (and its `/es/` twin): the existing static project
 * roster, PLUS the live "Contributions to other projects" summary. Written
 * by hand, like `homelabMarkdown`, because `PRJ_AS_OF` is a live capture
 * token, not a build-time `Updated:` date.
 *
 * @param siteUrl - Absolute site origin.
 * @param locale - Target locale.
 * @returns The complete file body.
 */
export async function projectsPageMarkdown(
  siteUrl: string,
  locale: "en" | "es",
): Promise<string> {
  const prefix = locale === "es" ? "/es" : "";
  const url = `${siteUrl}${prefix}/projects/`;

  const upstream = upstreamLines(locale, siteUrl);

  const t = useTranslations(locale);
  return [
    `# ${locale === "es" ? "Proyectos" : "Projects"}`,
    "",
    // The one-line summary every other twin opens with, and the only place
    // this one says its figures are live (GEO audit #10).
    `> ${t("pages.projects.twinIntro")}`,
    "",
    `Canonical: ${url}`,
    `Language: ${locale}`,
    `Alternate: ${alternateTwinUrl(url, locale)}`,
    `License: ${new URL(locale === "es" ? "/es/license/" : "/license/", url).href}`,
    `Live: ${PRJ.asOf}`,
    "",
    // The page's own order: note, activity band, the projects in development
    // (when there are any), maintained projects, the upstream block, the
    // maintenance table, archived projects, support.
    ...projectsMethodologyLines(locale),
    ...activityBandLines(locale),
    ...(await projectGroupLines("upcoming", locale, { live: true })),
    ...(await projectGroupLines("active", locale, { live: true })),
    ...upstream,
    ...(await maintenanceLines(locale)),
    ...(await projectGroupLines("archived", locale, { live: true })),
    ...(await supportLines(locale)),
    ...pageFaqLines(await getPageFaq("/projects/", locale), locale),
  ].join("\n");
}

/**
 * `/projects/contributions/index.md`: 100% build-time twin of
 * `ContributionsPage.astro`, with no `PRJ_*` token anywhere (verified by
 * `check-markdown-twins.mjs`'s sibling guard, `check-projects-ssr.mjs`, a
 * later task).
 *
 * @param siteUrl - Absolute site origin.
 * @param locale - Target locale.
 * @returns The complete file body.
 */
export async function contributionsPageMarkdown(
  siteUrl: string,
  locale: "en" | "es",
): Promise<string> {
  const t = useTranslations(locale);
  const prefix = locale === "es" ? "/es" : "";
  const url = `${siteUrl}${prefix}/projects/contributions/`;

  const contributionsEntry = await getEntry("profile", "contributions");
  if (contributionsEntry?.data.type !== "contributions") {
    throw new Error(
      "profile/contributions.yaml is missing or has the wrong type",
    );
  }
  const { displayName, answersLead } = contributionsEntry.data;

  const { summary, ledgerByYear, acceptedAnswers, achievements } =
    contributionsData;
  const asOfDate = new Date(contributionsData.asOf);
  // The page's counts, derived from the lists they head (N1).
  const listed = listedContributionCounts({
    ledgerByYear,
    issuesByProject: contributionsData.issuesByProject,
  });

  const byLanguage = languageCounts(contributionsData.contributedTo);
  const contributedToStars = new Map(
    contributionsData.contributedTo.map((row) => [row.project, row.stars]),
  );
  // A highlight as its card reads: headline and area, then the project, how
  // many merged and when, the reference PRs/MRs, the size, and the why.
  const highlightLine = (h: (typeof contributionsData.highlights)[number]) => {
    const platform = platformOf(h.platform);
    const project = foldProjectName(h.repo, displayName);
    const stars = contributedToStars.get(project);
    const numbers = h.numbers ?? [h.number];
    const count = h.merged ?? numbers.length;
    const refs = (h.refs ?? [{ number: h.number, title: null }]).map(
      (r) =>
        `[${itemRef({ ...h, number: r.number })}](${itemUrl({ ...h, fullName: h.repo, number: r.number })})`,
    );
    const more = count - refs.length;
    const span = mergedSpan(h.mergedFrom, h.mergedTo, locale, t);
    const diff = h.size ?? null;
    const size =
      diff === null
        ? null
        : diffSizeText({ ...diff, prs: 1 }, platform, locale)?.plain;
    const unit = t(
      platform === "gitlab"
        ? "pages.projectsContributions.highlightSeriesMrs"
        : "pages.projectsContributions.highlightSeriesPrs",
    );
    const facts = [
      numbers.length > 1 ? `${formatNumber(count, locale)} ${unit}` : null,
      span
        ? t("pages.projectsContributions.highlightMerged", { when: span })
        : null,
      refs.join(" ") +
        (more > 0
          ? ` ${t("pages.projectsContributions.highlightMore", { count: formatNumber(more, locale) })}`
          : ""),
      h.language,
      size,
      stars ? `${stars}★` : null,
    ]
      .filter(Boolean)
      .join(", ");
    const title = h.headline?.[locale] ?? `${h.repo} ${itemRef(h)}`;
    const domain = h.domain?.[locale] ? ` (${h.domain[locale]})` : "";
    return `- **${title}**${domain}, ${project} (${platformName(h.platform, t)}): ${h.why[locale]} ${facts}.`;
  };
  const highlightLines = shownHighlights(contributionsData.highlights).map(
    highlightLine,
  );
  const alsoNotableLines = (contributionsData.alsoNotable ?? []).map(
    highlightLine,
  );

  // The published advisories, as the page lists them (newest first), and
  // the count of reports not public yet.
  const advisories = contributionsData.securityAdvisories?.published ?? [];
  const advisoriesPending = contributionsData.securityAdvisories?.pending ?? 0;
  const advisoryLine = (a: (typeof advisories)[number]) => {
    const linkText = a.summary.replaceAll(/[[\]]/g, String.raw`\$&`);
    const meta = [
      a.ghsa,
      advisorySeverityLabel(a.severity, a.cvss, t, locale),
      ...(a.cwes.length > 0 ? [a.cwes.join(", ")] : []),
      t("pages.projectsContributions.advisoryPublishedOn", {
        date: formatDate(new Date(a.publishedAt), locale),
      }),
      advisoryCreditLabel(a.credit, t),
    ].filter(Boolean);
    return `- [${linkText}](${a.url}): ${meta.join(", ")}`;
  };
  // Grouped by project as the page's panel groups them, then the reports
  // not public yet under a heading of their own.
  const advisoryGroups = [
    ...Map.groupBy(advisories, (a) => foldProjectName(a.fullName, displayName)),
  ];
  const advisoryBlock =
    advisories.length > 0 || advisoriesPending > 0
      ? [
          `## ${t("pages.projectsContributions.advisoriesHeading", { count: advisories.length })}`,
          "",
          t("pages.projectsContributions.advisoriesIntro"),
          "",
          ...advisoryGroups.flatMap(([project, list]) => [
            `### ${project} (${t(list.length === 1 ? "pages.projectsContributions.advisoriesGroupCountOne" : "pages.projectsContributions.advisoriesGroupCount", { count: list.length })})`,
            "",
            ...list.map(advisoryLine),
            "",
          ]),
          ...(advisoriesPending > 0
            ? [
                `### ${t("pages.projectsContributions.advisoriesPendingHeading")}`,
                "",
                advisoriesPendingText(advisoriesPending, t),
                "",
              ]
            : []),
        ]
      : [];

  // One entry per project across every year, like the page itself.
  const ledgerEntries = ledgerProjects(
    ledgerByYear,
    contributionsData.contributedTo,
  );
  // The page's summary panel, a line per figure.
  const overviewLines = contributionsOverview(
    {
      projects: ledgerEntries.map(({ items, merged, open }) => ({
        platform: platformOf(items[0]?.platform),
        merged,
        open,
      })),
      issues: {
        total: listed.issues,
        open: listed.issuesOpen,
        closed: listed.issuesClosed,
        projects: Object.keys(contributionsData.issuesByProject).length,
      },
      advisories: {
        published: advisories.length,
        pending: advisoriesPending,
        severities: (["critical", "high", "medium", "low"] as const)
          .map((severity) => {
            const count = advisories.filter(
              (a) => a.severity === severity,
            ).length;
            return {
              name: advisorySeverityCountName(severity, count, t),
              count,
            };
          })
          .filter(({ count }) => count > 0),
      },
      languages: byLanguage,
    },
    t,
    (value) => formatNumber(value, locale),
  ).map(({ label, value, notes }) => {
    const detail = notes.length > 0 ? ` (${notes.join(" · ")})` : "";
    return `- ${label}: ${formatNumber(value, locale)}${detail}`;
  });
  const ledgerLines = [
    // The page's order and rows (scripts/ghc/ledger-view.mjs): most merged
    // work first, merged rows first inside each entry.
    ...ledgerEntries.flatMap(({ project, items, merged, open }) => [
      // Only the non-zero counts, joined as the page's summary joins them.
      `- **${project}** (${platformName(items[0]?.platform, t)}): ${[
        merged > 0 ? countLabel("summaryMerged", merged, t) : "",
        open > 0 ? countLabel("summaryOpen", open, t) : "",
      ]
        .filter(Boolean)
        .join(" · ")}`,
      // Every row, as the page lists them (it folds the ones past the
      // first ten under "Show the other N"; a twin has nothing to fold),
      // and the link to the platform's listing the page prints under
      // such an entry.
      ...items.map((it) => `  - ${ledgerItemLabel(it, t, locale)}`),
      ...(items.length > LEDGER_MAX_ITEMS
        ? [`  - ${listingLink(project, items, t)}`]
        : []),
    ]),
    "",
  ];

  // The page's order: the author's lead first, then the rest. The page's
  // JSON-LD restates only the lead, so this list is where the rest are
  // machine-readable (GEO audit #13, M4); brackets in a title are escaped,
  // as in the ledger rows, so that they cannot close the link text early.
  const answersSplit = splitAnswers(acceptedAnswers, answersLead, () => {});
  const answerLines = [...answersSplit.lead, ...answersSplit.rest].map((a) => {
    const linkText = a.title.replaceAll(/[[\]]/g, String.raw`\$&`);
    return `- ${foldProjectName(a.fullName, displayName)}: [${linkText}](${a.answerUrl})`;
  });

  // The page's shelf, line by line: tier and multiplier ("x4") for GitHub,
  // the estimated progress to the next tier where the page shows it, the
  // times awarded for a repeated GitLab award, and the note naming the achievements hidden by
  // design (twin audit 2026-09-27, W4).
  const achievementLine = (a: (typeof achievements)[number]) => {
    if (a.platform !== "gitlab") {
      const multiplier = a.tierNumber > 1 ? ` x${a.tierNumber}` : "";
      const progress =
        a.achievement !== "galaxy-brain" &&
        a.agrees &&
        a.nextThreshold > 0 &&
        a.count !== null
          ? `; ${t("pages.projectsContributions.achievementProgress", {
              value: a.count,
              max: a.nextThreshold,
              label: t("pages.projectsContributions.achievementEstimated"),
            })}`
          : "";
      return `- **${a.name}**${multiplier} (GitHub): ${tierLabel(a.tierName, t)}${progress}`;
    }
    // No award date, as on the page; a repeated award prints its count.
    const times = a.timesAwarded ?? 1;
    const awarded =
      times > 1
        ? t("pages.projectsContributions.achievementAwardedTimes", {
            count: times,
          })
        : null;
    // What the award means and, for a points level, where its points are
    // public, as the page prints them under the award.
    const meaning = gitlabAwardMeaning(a.achievement, locale);
    const pointsLink = meaning?.points
      ? ` ([${t("pages.projectsContributions.gitlabPointsLink")}](${gitlabPointsUrl(contributionsData.gitlab?.username ?? "jmrp")}))`
      : "";
    const details = [
      awarded,
      meaning ? `${meaning.text}${pointsLink}` : null,
    ].filter(Boolean);
    const multiplier = times > 1 ? ` x${times}` : "";
    return details.length > 0
      ? `- **${a.name}**${multiplier} (GitLab): ${details.join("; ")}`
      : `- **${a.name}**${multiplier} (GitLab)`;
  };
  const gitlabAchievementLines = achievements
    .filter((a) => a.platform === "gitlab")
    .map(achievementLine);
  const githubAchievementLines = achievements
    .filter((a) => a.platform !== "gitlab")
    .map(achievementLine);
  // The Credly group between the two: issuer and verification link, as
  // the page prints them.
  const credlyLines = credlySnapshot.badges.map(
    (badge) =>
      `- **${badge.name}** (${t("pages.projectsContributions.platformCredly")}): ${t(
        "pages.projectsContributions.credlyIssuedBy",
        { issuer: badge.issuer.name },
      )} ([${t("pages.projectsContributions.credlyVerify")}](${badge.url}))`,
  );
  const hasGithubAchievements = achievements.some(
    (a) => a.platform !== "gitlab",
  );

  // "Issues reported", with the per-project breakdown the page lists, in the
  // page's order (most issues first).
  const issueLines = Object.entries(contributionsData.issuesByProject)
    .toSorted(([, a], [, b]) => b.open + b.closed - (a.open + a.closed))
    .map(([project, counts]) => {
      const parts = [
        counts.open > 0 ? countLabel("summaryOpen", counts.open, t) : "",
        counts.closed > 0 ? countLabel("summaryClosed", counts.closed, t) : "",
      ].filter(Boolean);
      return `- ${project}: ${parts.join(" · ")}`;
    });

  return [
    ...documentHeader(
      t("pages.projectsContributions.title"),
      url,
      `${siteUrl}/llms.txt`,
      locale,
    ),
    "",
    t("pages.projectsContributions.snapshotIntro", {
      date: formatDate(asOfDate, locale),
      prs: formatNumber(listed.prs, locale),
      issues: formatNumber(listed.issues, locale),
      repos: formatNumber(
        contributionsData.listedRepos ?? summary.contributionTotals.repos,
        locale,
      ),
    }),
    "",
    ...overviewLines,
    "",
    t("pages.projectsContributions.overviewSource"),
    "",
    ...(byLanguage.length > 0
      ? [
          `${t("pages.projectsContributions.languagesLead")} ${byLanguage
            .map(([language, count]) => `${language} ${count}`)
            .join(", ")}`,
          "",
        ]
      : []),
    // The FAQ sits right after the intro, ahead of the highlights and the
    // ledger, not at the end as on the other twins: the ledger lists every
    // row (more than 11,000 words), so a chunking extractor that reads the
    // file in order met the answers last, if at all (GEO audit #13, O7).
    // `slice(1)` drops the block's leading blank line, which the intro
    // above already ends with.
    ...pageFaqLines(
      await getPageFaq("/projects/contributions/", locale),
      locale,
    ).slice(1),
    ...advisoryBlock,
    `## ${t("pages.projectsContributions.highlightsHeading")}`,
    "",
    ...highlightLines,
    "",
    ...(alsoNotableLines.length > 0
      ? [
          `### ${t("pages.projectsContributions.alsoNotableHeading")}`,
          "",
          ...alsoNotableLines,
          "",
        ]
      : []),
    `## ${t("pages.projectsContributions.ledgerHeading")}`,
    "",
    t("pages.projectsContributions.ledgerIntro"),
    "",
    t("pages.projectsContributions.ledgerTotals", {
      total: formatNumber(listed.prs, locale),
      merged: formatNumber(listed.codeMerged, locale),
      open: formatNumber(listed.codeOpen, locale),
      notMerged: formatNumber(listed.codeNotMerged, locale),
    }),
    "",
    ...ledgerLines,
    `## ${t("pages.projectsContributions.issuesHeading", {
      total: listed.issues,
      open: listed.issuesOpen,
      closed: listed.issuesClosed,
    })}`,
    "",
    ...issueLines,
    "",
    `## ${
      credlyLines.length > 0
        ? t("pages.projectsContributions.achievementsHeadingWithCredly")
        : t("pages.projectsContributions.achievementsHeading")
    }`,
    "",
    ...gitlabAchievementLines,
    ...credlyLines,
    ...githubAchievementLines,
    "",
    ...(hasGithubAchievements
      ? [t("pages.projectsContributions.achievementsHiddenNote"), ""]
      : []),
    `## ${t("pages.projectsContributions.answersHeading", { count: acceptedAnswers.length })}`,
    "",
    ...answerLines,
    "",
    t("pages.projectsContributions.answersFooter", {
      accepted: summary.answersCount,
      discussions: summary.discussionTotals.discussions,
      repos: summary.discussionTotals.repos,
    }),
    "",
  ].join("\n");
}
