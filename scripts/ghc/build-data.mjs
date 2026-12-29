/**
 * Builds the BUILD-TIME /projects contributions dataset,
 * `src/data/ghc/projects-contributions.json`: everything the
 * "Contributions to other projects" block, the /projects/contributions/
 * subpage and the "How I maintain projects" table render that is NOT a live
 * `PRJ_*` token: curated highlights, the full ledger grouped by year and
 * project, the "Contributed to" strip, achievements, per-card maintenance
 * signals (CI, CodeQL, Dependabot, docs-published, active days) and repo
 * hygiene.
 *
 * Falls back to the committed `src/data/ghc/fixture.json` (a real snapshot,
 * privacy-filtered exactly like every live run) when InfluxDB is
 * unreachable: CI runners and worktrees have no route to
 * `192.168.0.40:50107`, and the build must still produce a page. This
 * mirrors `ensureDownloadsData`/`setupDownloads` in
 * `src/integrations/pre-build/downloads.ts`.
 *
 * Every dataset written here carries a top-level `source` (`DATASET_SOURCE`
 * in `rebuild-state.mjs`): `live`, `fixture`, or `gitlab-fixture` when only
 * the GitLab.com part fell back. `deploy-live.mjs` records a projection only
 * for `live`, so a deploy built from the fixture cannot pass for live data.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { runWithConcurrency } from "../utils/concurrency.mjs";
import {
  deriveOwnProjects,
  foldProjectName,
  itemKey,
  loadContributionsConfig,
  pickPrimaryRepo,
} from "./contributions-yaml.mjs";
import { ensureAchievementBadges } from "./fetch-achievement-badges.mjs";
import { resolveInfluxConfig } from "./influx.mjs";
import { loadLandedPrs } from "./landed-prs.mjs";
import {
  combineSummary,
  gitlabContributedTo,
  loadGitlabPart,
  shapeGitlabAchievements,
} from "./merge-gitlab.mjs";
import {
  getAcceptedAnswers,
  getAchievements,
  getCiMatrix,
  getCiPassRate,
  getCodeQlCoverage,
  getCodeVsListingSplit,
  getCommunityIssueContributors,
  getCommunityPrContributors,
  getContributionTotals,
  getDependabotFixed,
  getDiscussionTotals,
  getDocsPublished,
  getFreshness,
  getFullLedger,
  getLastOwnerCommit,
  getLatestRelease,
  getMaintenanceActiveDays,
  getRepoHygiene,
  getReportedAdvisories,
  getStars,
  getUpstreamLandedCommits,
  getUpstreamRepoMeta,
  getUpstreamRepos,
} from "./queries.mjs";
import {
  collectedDatasetSource,
  DATASET_SOURCE,
  displayChangedAt,
  readState,
  resolveStatePath,
} from "./rebuild-state.mjs";
import {
  ACTIVE_REPOS,
  MAINTENANCE_REPOS,
  OWNER,
  SHOWN_ACHIEVEMENTS,
} from "./roster.mjs";

/** Path of the generated dataset, relative to the repository root. */
export const DATA_PATH = "src/data/ghc/projects-contributions.json";

/** Path of the committed fallback fixture, relative to the repository root. */
export const FIXTURE_PATH = "src/data/ghc/fixture.json";

/** How many of this module's InfluxDB queries may run at once: see
 * `scripts/utils/concurrency.mjs`'s doc comment: this collector's ~20-query
 * main batch (plus a 9-query per-repo follow-up) intermittently aborted
 * under `influx.mjs`'s 20 s timeout when fired all at once. */
const QUERY_CONCURRENCY = 3;

/** Collector families backing this dataset's `asOf` stamp. */
const FRESHNESS_FAMILIES = [
  "outbound",
  "discussions",
  "repo",
  "stars",
  "totals",
  "repo",
  "account",
];

/**
 * Filters achievements to {@link SHOWN_ACHIEVEMENTS} and redacts Pull
 * Shark's raw `count` (2382 on 2026-09-26): it is an AUTHENTICATED search
 * total that includes ~90 private-repo PRs, and `datos.md` is explicit that
 * it must never be printed as a public figure: the tier (`tierName`
 * "gold", `tierNumber` 4, `percent` 100) already says everything that is
 * safe to show, and it is at max tier so no progress bar is needed either.
 * Also drops ghchronicle's `image` URL: the badge is self-hosted under a
 * stable key (`fetch-achievement-badges.mjs`), so the dataset never
 * carries a `github.githubassets.com` address.
 *
 * @param {Awaited<ReturnType<typeof getAchievements>>} achievements - Raw rows.
 * @returns {Awaited<ReturnType<typeof getAchievements>>} Filtered, redacted rows.
 */
export function shapeAchievements(achievements) {
  return achievements
    .filter((row) => SHOWN_ACHIEVEMENTS.has(row.achievement))
    .map(({ image: _image, ...row }) =>
      row.achievement === "pull-shark" ? { ...row, count: null } : row,
    );
}

/**
 * Titles hidden by default (PLAN.md 8.2 #10): a pending-disclosure-shaped
 * title never renders without an explicit, reviewed opt-in in
 * `contributions.yaml`'s `securityTitleAllow`.
 */
const DEFAULT_SECURITY_TITLE_RE = /security|cve|vulnerab/i;

/**
 * Whether a ledger item's title/URL must be redacted from the detailed
 * listing: either it is in `contributions.yaml`'s `exclude` list, or its
 * title matches the default security pattern and nothing in
 * `securityTitleAllow` clears it.
 *
 * @param {{fullName: string, number: number, title: string, kind?: string, platform?: string}} item - A ledger item.
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions - Curation config.
 * @returns {boolean} True when the item must be redacted.
 */
export function isRedacted(item, contributions) {
  if (contributions.exclude.includes(itemKey({ kind: "", ...item })))
    return true;
  if (!DEFAULT_SECURITY_TITLE_RE.test(item.title)) return false;
  return contributions.securityTitleAllow.every(
    (pattern) => !new RegExp(pattern, "i").test(item.title),
  );
}

/**
 * Splits the full outbound ledger three ways: code and docs pull requests
 * by year and folded project, listing/packaging PRs by the account's own
 * project, and issues by folded project. See the call site for the rules.
 *
 * @param {import('./queries.mjs').LedgerItem[]} fullLedger - Every item.
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions - Curation config.
 * @param {Set<string>} listingSet - `contributions.listingRepos` as a set.
 * @returns {{ledgerByYear: object, issuesByProject: object, listingsByOwnProject: object, listedRepos: number}}
 *   The three views, and how many repositories the listed items live in.
 */
export function splitLedger(fullLedger, contributions, listingSet) {
  const excludeSet = new Set(contributions.exclude);
  const views = {
    ledgerByYear: {},
    /** @type {Record<string, {open: number, closed: number}>} */
    issuesByProject: {},
    /** @type {Record<string, Record<string, {fullName: string, merged: number, open: number}>>} */
    listingsByOwnProject: {},
    listedRepos: 0,
  };
  /** @type {Set<string>} */
  const repos = new Set();
  for (const item of fullLedger) {
    if (excludeSet.has(itemKey(item))) continue;
    // Listing and packaging PRs are not listed on the subpage (its
    // "Distribution and listings" section went on 2026-10-30), so their
    // repositories are not ones the page lists work in.
    const listing =
      item.kind !== "issue" &&
      item.platform !== "gitlab" &&
      listingSet.has(item.fullName);
    if (!listing) repos.add(`${item.platform ?? "github"}:${item.fullName}`);
    const project = foldProjectName(item.fullName, contributions.displayName);
    if (item.kind === "issue") {
      countIssue(views.issuesByProject, project, item);
    } else if (item.platform !== "gitlab" && listingSet.has(item.fullName)) {
      // Listing repositories are a GitHub classification; GitLab has none.
      countListing(views.listingsByOwnProject, project, item, contributions);
    } else {
      addToLedger(views.ledgerByYear, project, item, contributions);
    }
  }
  views.listedRepos = repos.size;
  return views;
}

/**
 * Counts one issue under its folded project.
 *
 * @param {Record<string, {open: number, closed: number}>} issuesByProject - Accumulator.
 * @param {string} project - Folded project name.
 * @param {import('./queries.mjs').LedgerItem} item - The issue.
 */
function countIssue(issuesByProject, project, item) {
  issuesByProject[project] ??= { open: 0, closed: 0 };
  issuesByProject[project][item.state === "open" ? "open" : "closed"] += 1;
}

/**
 * Counts one listing PR under every own project its title names. Closed
 * listing PRs are superseded attempts and are dropped.
 *
 * @param {Record<string, Record<string, {fullName: string, merged: number, open: number}>>} listingsByOwnProject - Accumulator.
 * @param {string} project - Folded name of the listing target.
 * @param {import('./queries.mjs').LedgerItem} item - The listing PR.
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions - Curation config.
 */
function countListing(listingsByOwnProject, project, item, contributions) {
  if (item.state === "closed") return;
  const owners = deriveOwnProjects(
    item.title,
    ACTIVE_REPOS,
    contributions.listingAliases,
  );
  for (const own of owners.length > 0 ? owners : ["other"]) {
    listingsByOwnProject[own] ??= {};
    const row = (listingsByOwnProject[own][project] ??= {
      fullName: item.fullName,
      merged: 0,
      open: 0,
    });
    row[item.state === "merged" ? "merged" : "open"] += 1;
  }
}

/**
 * Files one code/docs PR under its creation year and folded project,
 * redacting the title when the curation rules require it.
 *
 * @param {Record<string, Record<string, object[]>>} ledgerByYear - Accumulator.
 * @param {string} project - Folded project name.
 * @param {import('./queries.mjs').LedgerItem} item - The PR or MR.
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions - Curation config.
 */
function addToLedger(ledgerByYear, project, item, contributions) {
  const year = item.createdAt.slice(0, 4);
  ledgerByYear[year] ??= {};
  ledgerByYear[year][project] ??= [];
  const redacted = isRedacted(item, contributions);
  ledgerByYear[year][project].push({
    ...item,
    title: redacted ? null : item.title,
    redacted,
  });
}

/**
 * @typedef {object} ContributedToRow
 * @property {string} project Display name the row is grouped under.
 * @property {string} repo Repository that represents the row (link target).
 * @property {"github" | "gitlab"} platform Platform of `repo`.
 * @property {number} merged Merged code/docs PRs or MRs.
 * @property {string | null} lastMergedAt ISO timestamp of the latest merge.
 * @property {number | null} stars Star count of `repo`, or null if unknown.
 * @property {string | null} language Main language of `repo` as GitHub or
 *   GitLab detects it, or the `contributions.yaml` `language` override;
 *   null when unknown or hidden.
 */

/**
 * Merges "Contributed to" rows that share a display name, so a project with
 * merged work on both GitHub and GitLab (or two repos folded to the same
 * name) appears once: merge counts are summed, the latest merge date wins,
 * and the row {@link pickPrimaryRepo} chooses (the project's canonical repo,
 * else the one with more merges, else more stars) keeps its `repo`,
 * `platform` and `stars`. The result is sorted by stars, unknown counts last.
 *
 * @param {ContributedToRow[]} rows Rows from both platforms, in any order.
 * @param {Record<string, string>} [canonicalRepo] Display name → the repo
 *   that stands for the project (`contributions.yaml` `canonicalRepo`).
 * @returns {ContributedToRow[]} One row per project, most-starred first.
 */
export function mergeContributedTo(rows, canonicalRepo = {}) {
  /** @type {Map<string, ContributedToRow>} */
  const byProject = new Map();
  for (const row of rows) {
    const existing = byProject.get(row.project);
    if (!existing) {
      byProject.set(row.project, { ...row });
      continue;
    }
    const lastMergedAt =
      (row.lastMergedAt ?? "") > (existing.lastMergedAt ?? "")
        ? row.lastMergedAt
        : existing.lastMergedAt;
    const lead = pickPrimaryRepo([existing, row], canonicalRepo[row.project]);
    byProject.set(row.project, {
      project: row.project,
      repo: lead.repo,
      platform: lead.platform,
      stars: lead.stars,
      language: lead.language ?? null,
      merged: existing.merged + row.merged,
      lastMergedAt,
    });
  }
  return [...byProject.values()].sort(
    (a, b) => (b.stars ?? -1) - (a.stars ?? -1),
  );
}

/**
 * Applies the `contributions.yaml` `language` override to one row: a string
 * replaces the detected language, null hides it, no entry keeps it.
 *
 * @template {{project: string, language?: string | null}} T
 * @param {T} row - A "Contributed to" row.
 * @param {Record<string, string | null>} overrides - Display name → language.
 * @returns {T & {language: string | null}} The row.
 */
export function applyLanguageOverride(row, overrides) {
  return Object.hasOwn(overrides, row.project)
    ? { ...row, language: overrides[row.project] }
    : { ...row, language: row.language ?? null };
}

/**
 * @typedef {object} HighlightSize
 * @property {number} prs - How many PRs/MRs the sum covers.
 * @property {number | null} additions - Lines added, summed; null when any
 *   covered item has no line counts (the file count may still be known).
 * @property {number | null} deletions - Lines removed, summed; as above.
 * @property {number} changedFiles - Files touched, summed per item (a file
 *   touched by two PRs counts twice).
 */

/**
 * Sums the diff size of every PR/MR a highlight stands for
 * (`numbers`, else `number`), from the ledger of its platform. Null when
 * none of them has a size, so the page prints no size line at all rather
 * than a zero.
 *
 * @param {{repo: string, platform: string, numbers: readonly number[]}} entry - A featured entry.
 * @param {readonly {platform: string, kind: string, fullName: string, number: number,
 *   additions?: number | null, deletions?: number | null,
 *   changedFiles?: number | null}[]} items - Ledger items, both platforms.
 * @returns {HighlightSize | null} The size.
 */
export function highlightSize(entry, items) {
  const wanted = new Set(entry.numbers);
  const sized = items.filter(
    (item) =>
      item.platform === entry.platform &&
      item.kind === "pull_request" &&
      item.fullName === entry.repo &&
      wanted.has(item.number) &&
      typeof item.changedFiles === "number",
  );
  if (sized.length === 0) return null;
  const lines = sized.every(
    (item) =>
      typeof item.additions === "number" && typeof item.deletions === "number",
  );
  return {
    prs: sized.length,
    additions: lines
      ? sized.reduce((sum, item) => sum + (item.additions ?? 0), 0)
      : null,
    deletions: lines
      ? sized.reduce((sum, item) => sum + (item.deletions ?? 0), 0)
      : null,
    changedFiles: sized.reduce(
      (sum, item) => sum + (item.changedFiles ?? 0),
      0,
    ),
  };
}

/**
 * @typedef {object} HighlightFacts
 * @property {number} merged - How many of the entry's numbers the ledger
 *   holds as merged.
 * @property {string | null} mergedFrom - ISO time of the first merge.
 * @property {string | null} mergedTo - ISO time of the last merge.
 * @property {{number: number, title: string | null}[]} refs - The chips, in
 *   the entry's order, each with its title (null when redacted or unknown).
 */

/**
 * The facts a highlight card prints besides its size: how many of its
 * PRs/MRs merged, when the first and last of them merged, and the title of
 * each chip, all read from the ledger of its platform.
 *
 * @param {{repo: string, platform: string, numbers: readonly number[],
 *   refs: readonly number[]}} entry - A featured or also-notable entry.
 * @param {readonly {platform: string, kind: string, fullName: string,
 *   number: number, state: string, createdAt: string,
 *   hoursToMerge?: number | null, title?: string | null}[]} items - Raw
 *   ledger items, both platforms (not yet redacted).
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions -
 *   Curation config: a chip's title is withheld exactly when the ledger
 *   withholds it ({@link isRedacted}).
 * @returns {HighlightFacts} The facts.
 */
export function highlightFacts(entry, items, contributions) {
  const own = items.filter(
    (item) =>
      item.platform === entry.platform &&
      item.kind === "pull_request" &&
      item.fullName === entry.repo,
  );
  const byNumber = new Map(own.map((item) => [item.number, item]));
  const mergedTimes = entry.numbers
    .map((n) => byNumber.get(n))
    .filter((item) => item?.state === "merged")
    .map((item) =>
      new Date(
        Date.parse(item.createdAt) + (item.hoursToMerge ?? 0) * 3_600_000,
      ).toISOString(),
    )
    .sort((a, b) => a.localeCompare(b));
  return {
    merged: mergedTimes.length,
    mergedFrom: mergedTimes[0] ?? null,
    mergedTo: mergedTimes.at(-1) ?? null,
    refs: entry.refs.map((n) => {
      const item = byNumber.get(n);
      return {
        number: n,
        title:
          item?.title && !isRedacted(item, contributions) ? item.title : null,
      };
    }),
  };
}

/**
 * The language a highlight shows: its project's, as the "Contributed to"
 * row carries it (overrides applied), else the override alone.
 *
 * @param {{repo: string}} entry - A featured entry.
 * @param {readonly {project: string, language: string | null}[]} contributedTo - Rows.
 * @param {import('./contributions-yaml.mjs').ContributionsConfig} contributions - Config.
 * @returns {string | null} The language.
 */
export function highlightLanguage(entry, contributedTo, contributions) {
  const project = foldProjectName(entry.repo, contributions.displayName);
  const row = contributedTo.find((r) => r.project === project);
  if (row) return row.language;
  return Object.hasOwn(contributions.language, project)
    ? contributions.language[project]
    : null;
}

/**
 * Runs every build-time query and shapes the dataset. Network-calling;
 * {@link buildDataset} below wraps it with the fixture fallback.
 *
 * @param {import('./influx.mjs').InfluxConfig} connection - Connection settings.
 * @param {string} root - Repository root (for `contributions.yaml` and the
 *   GitHub metadata cache).
 * @param {object} [options] - Options.
 * @param {(line: string) => void} [options.warn] - Warning sink.
 * @param {typeof loadGitlabPart} [options.loadGitlab] - Injectable GitLab
 *   loader (tests).
 * @param {typeof loadLandedPrs} [options.loadLanded] - Injectable reader of
 *   the pull requests a project landed itself (tests).
 * @returns {Promise<object>} The dataset, ready to serialize.
 */
export async function collectDataset(
  connection,
  root,
  {
    warn = console.warn,
    loadGitlab = loadGitlabPart,
    loadLanded = loadLandedPrs,
  } = {},
) {
  const config = { ...connection, landedPrs: await loadLanded({ warn }) };
  const contributions = loadContributionsConfig(root);
  const listingSet = new Set(contributions.listingRepos);

  const [
    contributionTotals,
    codeVsListingSplit,
    fullLedger,
    acceptedAnswers,
    discussionTotals,
    upstreamRepos,
    achievements,
    freshness,
    issueContributors,
    prContributors,
    upstreamLandedCommits,
    dependabot,
    maintenanceActiveDays,
    lastOwnerCommit,
    ciMatrix,
    ciPassRate,
    codeQl,
    hygiene,
    cardStars,
    cardReleases,
    securityAdvisories,
  ] = await runWithConcurrency(
    [
      () => getContributionTotals(config),
      () => getCodeVsListingSplit(config, contributions.listingRepos),
      () => getFullLedger(config),
      () => getAcceptedAnswers(config),
      () => getDiscussionTotals(config),
      () => getUpstreamRepos(config),
      () => getAchievements(config),
      () => getFreshness(config, FRESHNESS_FAMILIES),
      () => getCommunityIssueContributors(config),
      () => getCommunityPrContributors(config),
      () => getUpstreamLandedCommits(config),
      () => getDependabotFixed(config, MAINTENANCE_REPOS),
      () => getMaintenanceActiveDays(config, ACTIVE_REPOS),
      () => getLastOwnerCommit(config, ACTIVE_REPOS),
      () => getCiMatrix(config, MAINTENANCE_REPOS),
      () => getCiPassRate(config, MAINTENANCE_REPOS),
      () => getCodeQlCoverage(config, MAINTENANCE_REPOS),
      () => getRepoHygiene(config, MAINTENANCE_REPOS),
      () => getStars(config, ACTIVE_REPOS),
      () => getLatestRelease(config, ACTIVE_REPOS),
      () => getReportedAdvisories(config),
    ],
    QUERY_CONCURRENCY,
  );

  // Self-host the badge artwork for the shown achievements at the tier now
  // held. Never throws; a failure keeps the committed files.
  await ensureAchievementBadges(
    achievements.filter((row) => SHOWN_ACHIEVEMENTS.has(row.achievement)),
    { root },
  );

  // GitLab.com: collected live, or the fixture's GitLab part (only that
  // part) when GitLab.com is unreachable. Never throws.
  const { part: gitlab, fromFixture: gitlabFromFixture } = await loadGitlab({
    root,
    fixturePath: path.join(root, FIXTURE_PATH),
    contributions,
    warn,
  });

  const docsPublished = await getDocsPublished(
    config,
    MAINTENANCE_REPOS.map((repo) => `${OWNER}/${repo}`),
  );

  // ── Ledger, split three ways. The code ledger holds code and docs PULL
  // REQUESTS only; listing/packaging PRs go to `listingsByOwnProject`
  // (grouped by the account's own project they publish, derived from the
  // title); issues go to `issuesByProject`. `exclude` removes an item from
  // every list (it still counts in the live summary, which must match
  // GitHub's own search). Closed listing PRs are superseded attempts and are
  // dropped. ──
  const allItems = [...fullLedger, ...gitlab.items];
  // A highlight names its PRs/MRs by hand; say so when the ledger does not
  // hold one of them as merged, since its card counts only merged ones.
  for (const entry of [
    ...contributions.featured,
    ...contributions.alsoNotable,
  ]) {
    const { merged } = highlightFacts(entry, allItems, contributions);
    if (merged < entry.numbers.length) {
      warn(
        `contributions.yaml: ${entry.repo} lists ${entry.numbers.length} numbers, the ledger holds ${merged} of them as merged.`,
      );
    }
  }
  const { ledgerByYear, issuesByProject, listingsByOwnProject, listedRepos } =
    splitLedger(allItems, contributions, listingSet);

  // ── `contributedTo`: folded projects with merged code/docs, ordered by
  // star count (fetched live from GitHub, cached). The subpage's ItemList
  // keeps this order; the /projects strip and the home line pick their rows
  // with scripts/ghc/upstream-strip.mjs (merged work in the last year) ──
  /** @type {Map<string, {project: string, merged: number, lastMergedAt: string,
   *   primaryRepo: string, perRepo: {repo: string, merged: number}[]}>} */
  const foldedCode = new Map();
  for (const repo of upstreamRepos) {
    if (repo.merged === 0 || listingSet.has(repo.fullName)) continue;
    const project = foldProjectName(repo.fullName, contributions.displayName);
    const existing = foldedCode.get(project) ?? {
      project,
      merged: 0,
      lastMergedAt: repo.lastMergedAt,
      primaryRepo: repo.fullName,
      perRepo: [],
    };
    existing.merged += repo.merged;
    if ((repo.lastMergedAt ?? "") > (existing.lastMergedAt ?? "")) {
      existing.lastMergedAt = repo.lastMergedAt;
    }
    existing.perRepo.push({ repo: repo.fullName, merged: repo.merged });
    // The canonical repo (or the one with the most merges) represents the
    // group's star count and link.
    existing.primaryRepo = pickPrimaryRepo(
      existing.perRepo,
      contributions.canonicalRepo[project],
    ).repo;
    foldedCode.set(project, existing);
  }
  // Upstream stars come from ghchronicle's `gh_upstream_repo` (2.6.0);
  // a repository it has no row for renders with no star count.
  const repoMeta = await getUpstreamRepoMeta(
    config,
    [...foldedCode.values()].map((entry) => entry.primaryRepo),
  );
  const contributedTo = mergeContributedTo(
    [
      ...[...foldedCode.values()].map((entry) => ({
        project: entry.project,
        repo: entry.primaryRepo,
        platform: "github",
        merged: entry.merged,
        lastMergedAt: entry.lastMergedAt,
        stars: repoMeta[entry.primaryRepo]?.stars ?? null,
        language: repoMeta[entry.primaryRepo]?.language ?? null,
      })),
      ...gitlabContributedTo(
        gitlab,
        contributions.displayName,
        contributions.canonicalRepo,
      ),
    ],
    contributions.canonicalRepo,
  ).map((row) => applyLanguageOverride(row, contributions.language));

  // Hours to merge of every merged code/docs PR or MR, both platforms, for
  // the combined median.
  const codeMergeHours = allItems
    .filter(
      (item) =>
        item.kind === "pull_request" &&
        item.state === "merged" &&
        item.hoursToMerge !== null &&
        (item.platform === "gitlab" || !listingSet.has(item.fullName)),
    )
    .map((item) => item.hoursToMerge);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    asOf: freshness.asOf,
    // `gitlab-fixture` when the GitLab.com part fell back: not live either
    // (GEO audit #11).
    source: collectedDatasetSource({ gitlabFromFixture }),
    summary: combineSummary(
      {
        contributionTotals,
        codeVsListingSplit,
        answersCount: acceptedAnswers.length,
        discussionTotals,
      },
      gitlab.items,
      codeMergeHours,
    ),
    // Repositories the subpage's rows live in, both platforms, after
    // `exclude` (GEO audit #10: the header said 55 from the search totals,
    // three of them only the excluded items' repositories).
    listedRepos,
    highlights: contributions.featured.map((entry) => ({
      ...entry,
      redacted: false,
      size: highlightSize(entry, allItems),
      language: highlightLanguage(entry, contributedTo, contributions),
      ...highlightFacts(entry, allItems, contributions),
    })),
    // The second tier under the highlights, with the same facts.
    alsoNotable: contributions.alsoNotable.map((entry) => ({
      ...entry,
      redacted: false,
      size: highlightSize(entry, allItems),
      language: highlightLanguage(entry, contributedTo, contributions),
      ...highlightFacts(entry, allItems, contributions),
    })),
    contributedTo,
    acceptedAnswers,
    // Advisories reported in other people's repositories: the published
    // ones in full, the rest only as a count (never their text).
    securityAdvisories,
    ledgerByYear,
    issuesByProject,
    listingsByOwnProject,
    achievements: [
      ...shapeAchievements(achievements).map((row) => ({
        platform: "github",
        ...row,
      })),
      ...shapeGitlabAchievements(gitlab.achievements),
    ],
    communityContributors: { issues: issueContributors, prs: prContributors },
    upstreamLandedCommits,
    dependabot,
    maintenance: MAINTENANCE_REPOS.map((repo) => ({
      repo,
      activeDays12m:
        maintenanceActiveDays.find((r) => r.repo === repo)?.activeDays12m ?? 0,
      lastOwnerCommitAt:
        lastOwnerCommit.find((r) => r.repo === repo)?.lastCommitAt ?? null,
      ci: ciMatrix.find((r) => r.repo === repo) ?? { repo, jobs: 0, os: [] },
      ciPassRate90d: ciPassRate.find((r) => r.repo === repo) ?? null,
      codeQl: codeQl.find((r) => r.repo === repo) ?? null,
      hygiene: hygiene.find((r) => r.repo === repo) ?? null,
      docsPublished:
        docsPublished.find((r) => r.fullName === `${OWNER}/${repo}`) ?? null,
    })),
    cardFacts: shapeCardFacts(ACTIVE_REPOS, cardStars, cardReleases),
    // The raw GitLab.com part, kept whole so a build that cannot reach
    // GitLab.com falls back to exactly this part of the committed fixture.
    gitlab,
  };
}

/**
 * The build-time view of each active card's live rows: the same InfluxDB
 * queries `write-summary.mjs` turns into the `PRJ_*` tokens, read once at
 * build. The HTML card hides a row with a `*_CLASS` token at serve time; the
 * markdown twin has no CSS, so it prints a row only when these facts say the
 * card shows it (production audit 2026-09-27, N7): no stable release means
 * no version row, zero stars no stars row, a zero 30-day gain no suffix.
 * Pure.
 *
 * @param {readonly string[]} repos - Active roster repos, in roster order.
 * @param {readonly {repo: string, stars: number, stars30d: number}[]} stars - {@link getStars} rows.
 * @param {readonly {repo: string, tag: string}[]} releases - {@link getLatestRelease} rows.
 * @returns {Record<string, {stars: number, stars30d: number, releaseTag: string | null}>}
 *   Facts per repo; a repo the star query did not return counts as 0 stars.
 */
export function shapeCardFacts(repos, stars, releases) {
  return Object.fromEntries(
    repos.map((repo) => {
      const star = stars.find((row) => row.repo === repo);
      return [
        repo,
        {
          stars: star?.stars ?? 0,
          stars30d: star?.stars30d ?? 0,
          releaseTag: releases.find((row) => row.repo === repo)?.tag ?? null,
        },
      ];
    }),
  );
}

/**
 * Writes `value` to `outPath` as indented JSON, atomically (temp file +
 * rename), creating the directory if needed.
 *
 * @param {string} outPath - Destination.
 * @param {unknown} value - JSON-serializable value.
 */
function writeJsonAtomically(outPath, value) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmpPath, outPath);
}

/**
 * Copies the committed fixture to `outPath`, stamped `source: "fixture"`.
 * Stamped rather than copied byte for byte: the fixture is refreshed from a
 * live dataset, so a verbatim copy could carry that dataset's `live`.
 *
 * @param {string} fixturePath - Absolute fixture path.
 * @param {string} outPath - Absolute destination.
 */
function writeFixtureCopy(fixturePath, outPath) {
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  writeJsonAtomically(outPath, { ...fixture, source: DATASET_SOURCE.fixture });
}

/**
 * Writes {@link DATA_PATH} atomically, falling back to the committed
 * {@link FIXTURE_PATH} on failure (stamped `source: "fixture"`, see
 * {@link writeFixtureCopy}).
 *
 * @param {object} options - Options.
 * @param {string} [options.root] - Repository root; defaults to `process.cwd()`.
 * @param {import('./influx.mjs').InfluxConfig} [options.config] - Connection settings.
 * @param {(line: string) => void} [options.log] - Progress sink.
 * @param {(line: string) => void} [options.warn] - Warning sink.
 * @param {(config: import('./influx.mjs').InfluxConfig, root: string,
 *   options: {warn: (line: string) => void}) => Promise<object>}
 *   [options.collect] - Overrides {@link collectDataset}; unit tests use
 *   this to exercise the atomic-write / fixture-fallback logic without a
 *   real InfluxDB connection.
 * @returns {Promise<{wrote: boolean, fromFixture: boolean}>} Outcome.
 */
export async function buildDataset({
  root = process.cwd(),
  config,
  log = () => {},
  warn = console.warn,
  collect = collectDataset,
} = {}) {
  const outPath = path.join(root, DATA_PATH);
  const fixturePath = path.join(root, FIXTURE_PATH);

  try {
    const resolvedConfig = config ?? resolveInfluxConfig();
    const dataset = await collect(resolvedConfig, root, { warn });
    // When the displayed part last changed, against the state the live build
    // recorded; the pages' dates fold it in (GEO audit #10, M3).
    dataset.displayChangedAt = displayChangedAt(
      dataset,
      readState(resolveStatePath()),
    );
    writeJsonAtomically(outPath, dataset);
    log(
      `  ✓ Wrote ${DATA_PATH} (${dataset.highlights.length} highlights, ` +
        `${dataset.contributedTo.length} upstream projects, as_of ${String(dataset.asOf)})`,
    );
    if (dataset.source === DATASET_SOURCE.gitlabFixture) {
      warn(
        `${DATA_PATH} carries the GitLab.com part of the fixture (source "${DATASET_SOURCE.gitlabFixture}"): deploy-live will not record this build as live data.`,
      );
    }
    return { wrote: true, fromFixture: false };
  } catch (error) {
    const message = (
      error instanceof Error ? error.message : String(error)
    ).replaceAll(/[\r\n\t]+/g, " ");
    warn(`Could not build the /projects contributions dataset (${message}).`);
    if (!fs.existsSync(fixturePath)) {
      warn(
        `No fixture at ${FIXTURE_PATH} either; leaving ${DATA_PATH} untouched.`,
      );
      return { wrote: false, fromFixture: false };
    }
    writeFixtureCopy(fixturePath, outPath);
    warn(
      `Copied the committed fixture to ${DATA_PATH} (source "${DATASET_SOURCE.fixture}") so the build still renders; deploy-live will not record it as live data.`,
    );
    return { wrote: true, fromFixture: true };
  }
}

/**
 * Guarantees {@link DATA_PATH} exists (without touching the network),
 * copying the fixture (stamped `source: "fixture"`) when it does not.
 * Mirrors `ensureDownloadsData`: every command that resolves modules needs
 * the file to exist because pages import it statically.
 *
 * @param {string} [root] - Repository root; defaults to `process.cwd()`.
 * @returns {boolean} Whether the fixture was copied (false when the file
 *   already existed).
 */
export function ensureDataset(root = process.cwd()) {
  const outPath = path.join(root, DATA_PATH);
  if (fs.existsSync(outPath)) return false;
  writeFixtureCopy(path.join(root, FIXTURE_PATH), outPath);
  return true;
}

// Allow `node scripts/ghc/build-data.mjs` to run standalone.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { wrote } = await buildDataset({
    log: (line) => console.log(line),
    warn: (line) => console.warn(line),
  });
  process.exit(wrote ? 0 : 1);
}
