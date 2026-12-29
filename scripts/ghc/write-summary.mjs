/**
 * Writes the LIVE /projects summary JSON: a flat map of `PRJ_*` token →
 * already-validated primitive (number, string or null), plus `as_of`.
 *
 * This is the repo-side half of the architecture
 * `plan/projects-ghchronicle/json-vs-influx.md` recommends: this script (run
 * from a systemd timer on the production host, per PLAN.md section 7.1)
 * queries InfluxDB 3 and writes a small JSON file; a LATER task's nginx Lua
 * module (`projects_ssr_metrics.lua`, not part of this change) reads that
 * file, through the same stale-while-revalidate engine
 * `homelab_ssr_metrics.lua` already runs, and substitutes `PRJ_*` tokens
 * with locale-formatted text. No InfluxDB token or query classification
 * logic ever needs to reach nginx.
 *
 * ── Local development ──────────────────────────────────────────────────
 * `source /etc/ghchronicle/ghchronicle.env && export GHC_INFLUX_TOKEN="$INFLUX_TOKEN"`
 * then `node scripts/ghc/write-summary.mjs`. The token is read-only against
 * the `github` database; see PLAN.md 8.2 #2 for the token-scope decision.
 * NEVER print, log or write the token anywhere: `influx.mjs` already
 * enforces this for its own error messages.
 *
 * ── Failure behavior ──────────────────────────────────────────────────
 * A failed query keeps the previous summary file untouched (the "last good"
 * pattern `refreshDownloadsFile` in `scripts/refresh-downloads.mjs` already
 * uses) and reports the failure through `warn`; it never throws when a
 * previous file exists to fall back to. The releases are the exception, see
 * below. With no previous file AND a failed
 * fetch, it writes a fully-null summary (every token present, every value
 * `null`) so a downstream consumer that requires every declared key to
 * exist never crashes on a missing key, only on a missing FILE.
 *
 * ── Releases while InfluxDB is off ────────────────────────────────────
 * The last good file says nothing about its age on a card, so a project
 * kept showing v4.0.1 a day after 4.1.0 was out (2026-12-13). When InfluxDB
 * fails, the release tokens alone are refreshed from GitHub's public API
 * ({@link fetchLatestReleases}), at most once an hour, and `releasesAt`
 * records when; `generatedAt` keeps dating everything else. If GitHub cannot
 * be read either and the releases are older than a day, their tokens are
 * cleared, which hides the line. The other figures stay: the page prints
 * their capture time (`PRJ_AS_OF`). nginx reads `tokens` only, so none of
 * this needs a change there.
 *
 * ── GitLab.com ────────────────────────────────────────────────────────
 * `PRJ_CODE_MERGED`, `PRJ_PR_OPEN` and `PRJ_CODE_UPSTREAMS` are GitHub +
 * GitLab.com sums (GitLab merge requests are all code or docs: it has no
 * listing repositories). The GitLab half is fetched with the read-only
 * `GITLAB_COM_TOKEN_READ_ONLY` and persisted beside the tokens, under
 * `gitlab`, in the same file. When GitLab.com fails, the LAST GOOD GitLab
 * half from that file is reused (and the failure logged), so the published
 * figures never drop by the GitLab share for one bad sweep. Token names are
 * unchanged, so the nginx Lua module needs no change: it reads `tokens`
 * only.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { createGitlabClient } from "../gl/client.mjs";
import { collectGitlab } from "../gl/collect.mjs";
import { summarizeGitlab } from "../gl/normalize.mjs";
import { runWithConcurrency } from "../utils/concurrency.mjs";
import {
  foldProjectName,
  loadContributionsConfig,
} from "./contributions-yaml.mjs";
import { fetchLatestReleases } from "./github-releases.mjs";
import { resolveInfluxConfig } from "./influx.mjs";
import { loadLandedPrs } from "./landed-prs.mjs";
import {
  getAcceptedAnswers,
  getActivityBand,
  getCodeVsListingSplit,
  getContributionTotals,
  getFreshness,
  getHeaderActivityBand,
  getLatestRelease,
  getStars,
  getUpstreamRepos,
} from "./queries.mjs";
import { ACTIVE_REPOS, projectTokenId } from "./roster.mjs";

/** Default output path, relative to the repository root. */
export const DEFAULT_SUMMARY_PATH = ".cache/ghc/projects-summary.json";

/** Collector families whose oldest successful sweep backs every live number
 * this summary publishes (contributions, stars, releases). */
const FRESHNESS_FAMILIES = [
  "outbound",
  "discussions",
  "repo",
  "stars",
  "totals",
];

/** CSS class applied to a `*_CLASS` token to hide the figure it gates. */
const HIDE_CLASS = "prj-hide";
/** CSS class applied when the figure should render. */
const SHOW_CLASS = "";

const HOUR_MS = 3_600_000;

/** While InfluxDB is off, releases read from GitHub are kept this long
 * before asking again (the timer runs every 10 minutes). */
const RELEASES_REFRESH_MS = HOUR_MS;

/** Releases older than this are hidden rather than shown as current. */
const RELEASES_MAX_AGE_MS = 24 * HOUR_MS;

/** How many of this module's InfluxDB queries may run at once. Firing all
 * ~10 concurrently intermittently aborted under `influx.mjs`'s 20 s
 * timeout; a small cap plus `influx.mjs`'s own one-retry-on-abort is enough
 * headroom without serializing the whole collection. */
const QUERY_CONCURRENCY = 3;

/**
 * Runs every query the live summary needs and returns the raw shaped
 * results, with no token names yet, so this half is independently testable
 * against a live database without asserting on the token contract, and
 * {@link buildSummaryTokens} is independently testable with canned data and
 * no network.
 *
 * @param {import('./influx.mjs').InfluxConfig} connection - Connection settings.
 * @param {string} root - Repository root, for reading `contributions.yaml`.
 * @returns {Promise<RawSummaryData>} Raw query results.
 */
export async function collectSummaryData(connection, root) {
  const config = { ...connection, landedPrs: await loadLandedPrs() };
  const contributions = loadContributionsConfig(root);
  const listingSet = new Set(contributions.listingRepos);

  const [
    contributionTotals,
    codeVsListingSplit,
    upstreamRepos,
    acceptedAnswers,
    headerBand,
    activityBand,
    freshness,
    stars,
    releases,
  ] = await runWithConcurrency(
    [
      () => getContributionTotals(config),
      () => getCodeVsListingSplit(config, contributions.listingRepos),
      () => getUpstreamRepos(config),
      () => getAcceptedAnswers(config),
      () => getHeaderActivityBand(config),
      () => getActivityBand(config),
      () => getFreshness(config, FRESHNESS_FAMILIES),
      () => getStars(config, ACTIVE_REPOS),
      () => getLatestRelease(config, ACTIVE_REPOS),
    ],
    QUERY_CONCURRENCY,
  );

  // Distinct upstream PROJECTS (owner, folded per contributions.yaml's
  // displayName) with at least one merged CODE/DOCS pull request, listing
  // repos excluded, per the owner's "unit of a project" decision.
  const codeUpstreamProjects = new Set(
    upstreamRepos
      .filter((repo) => repo.merged > 0 && !listingSet.has(repo.fullName))
      .map((repo) => foldProjectName(repo.fullName, contributions.displayName)),
  );

  return {
    contributionTotals,
    codeVsListingSplit,
    codeUpstreamProjects: [...codeUpstreamProjects].toSorted((a, b) =>
      a.localeCompare(b),
    ),
    answersCount: acceptedAnswers.length,
    headerBand,
    activityBand,
    freshness,
    stars,
    releases,
  };
}

/**
 * @typedef {object} RawSummaryData
 * @property {Awaited<ReturnType<typeof getContributionTotals>>} contributionTotals
 * @property {Awaited<ReturnType<typeof getCodeVsListingSplit>>} codeVsListingSplit
 * @property {string[]} codeUpstreamProjects - Folded GitHub project names
 *   with at least one merged code/docs PR.
 * @property {number} answersCount
 * @property {Awaited<ReturnType<typeof getHeaderActivityBand>>} headerBand
 * @property {Awaited<ReturnType<typeof getActivityBand>>} activityBand
 * @property {Awaited<ReturnType<typeof getFreshness>>} freshness
 * @property {Awaited<ReturnType<typeof getStars>>} stars
 * @property {Awaited<ReturnType<typeof getLatestRelease>>} releases
 */

/**
 * @typedef {object} GitlabSummary
 * @property {string} fetchedAt - When this GitLab half was collected.
 * @property {number} merged - Merged merge requests.
 * @property {number} open - Open merge requests.
 * @property {number} closed - Closed, unmerged merge requests.
 * @property {string[]} projects - Folded project names with a merged MR.
 */

/**
 * Collects the GitLab.com half of the live summary: authored merge requests
 * in public, non-own projects, counted and folded.
 *
 * @param {string} root - Repository root, for `contributions.yaml`.
 * @param {() => import('../gl/client.mjs').GitlabClient} [makeClient] - Injectable client factory.
 * @returns {Promise<GitlabSummary | null>} The half, or null when
 *   `contributions.yaml` declares no GitLab account.
 */
export async function collectGitlabSummary(
  root,
  makeClient = () => createGitlabClient(),
) {
  const contributions = loadContributionsConfig(root);
  if (!contributions.gitlab) return null;
  const { items, fetchedAt } = await collectGitlab(
    makeClient(),
    contributions.gitlab,
    { withIssues: false, withAchievements: false, withDetails: false },
  );
  return { fetchedAt, ...summarizeGitlab(items, contributions.displayName) };
}

/**
 * One active card's tokens: stars, their 30-day delta, the latest release,
 * and the classes that hide a row with nothing to show.
 *
 * @param {string} id - Token segment from `projectTokenId`.
 * @param {{stars: number, stars30d: number}} [star] - Star row, if any.
 * @param {{tag: string, ageDays: number}} [release] - Release row, if any.
 * @returns {Record<string, number | string | null>} The card's tokens.
 */
function cardTokens(id, star, release) {
  return {
    [`PRJ_${id}_STARS`]: star ? star.stars : null,
    [`PRJ_${id}_STARS_30D`]: star ? star.stars30d : null,
    // A card with no stars shows no stars row: "0" reads as a verdict.
    [`PRJ_${id}_STARS_CLASS`]: star?.stars > 0 ? SHOW_CLASS : HIDE_CLASS,
    [`PRJ_${id}_STARS_30D_CLASS`]: star?.stars30d > 0 ? SHOW_CLASS : HIDE_CLASS,
    ...releaseTokens(id, release),
  };
}

/**
 * One card's release tokens; with no release, null values and the class
 * that hides the line.
 *
 * @param {string} id - Token segment from `projectTokenId`.
 * @param {{tag: string, ageDays: number}} [release] - Release row, if any.
 * @returns {Record<string, number | string | null>} The three tokens.
 */
function releaseTokens(id, release) {
  return {
    [`PRJ_${id}_REL_TAG`]: release ? release.tag : null,
    [`PRJ_${id}_REL_AGE`]: release ? release.ageDays : null,
    [`PRJ_${id}_REL_CLASS`]: release ? SHOW_CLASS : HIDE_CLASS,
  };
}

/**
 * Every active card's release tokens.
 *
 * @param {readonly {repo: string, tag: string, ageDays: number}[]} releases
 *   Latest release per repo; an empty list hides every release line.
 * @returns {Record<string, number | string | null>} The tokens.
 */
function allReleaseTokens(releases) {
  const byRepo = new Map(releases.map((row) => [row.repo, row]));
  return Object.assign(
    {},
    ...ACTIVE_REPOS.map((repo) =>
      releaseTokens(projectTokenId(repo), byRepo.get(repo)),
    ),
  );
}

/**
 * The global (not per-card) summary tokens and how each is read from the
 * raw data. The ONE list of global keys: {@link buildSummaryTokens} fills
 * every entry and {@link buildNullSummary} nulls the same keys, so the live
 * and degraded shapes cannot drift apart.
 *
 * @type {Readonly<Record<string, (raw: RawSummaryData, gitlab: GitlabSummary | null) => number | string | null>>}
 */
export const GLOBAL_SUMMARY_TOKENS = Object.freeze({
  PRJ_CODE_MERGED: (raw, gitlab) =>
    raw.codeVsListingSplit.codeOrDocs.merged + (gitlab?.merged ?? 0),
  PRJ_CODE_UPSTREAMS: (raw, gitlab) =>
    new Set([...raw.codeUpstreamProjects, ...(gitlab?.projects ?? [])]).size,
  // CODE PRs only (excludes contributions.yaml listingRepos): the owner
  // decided the open-review tile must not blend packaging/listing PRs into
  // the "under review" figure. `contributionTotals.prOpen` (all kinds) is
  // still available for the subpage's book-keeping totals.
  PRJ_PR_OPEN: (raw, gitlab) =>
    raw.codeVsListingSplit.codeOrDocs.open + (gitlab?.open ?? 0),
  PRJ_ANSWERS: (raw) => raw.answersCount,
  PRJ_RELEASES_90D: (raw) => raw.headerBand.releases90d,
  PRJ_STARS_30D: (raw) => raw.headerBand.stars30d,
  PRJ_ACTIVE_DAYS: (raw) => raw.activityBand.activeDays,
  PRJ_STREAK: (raw) => raw.activityBand.streakDays,
  PRJ_AS_OF: (raw) => raw.freshness.asOf,
});

/**
 * Shapes {@link RawSummaryData} into the flat `PRJ_*` token map this module
 * publishes: pure and network-free, so it is unit-tested with canned data.
 *
 * Every token declared in `src/components/projects/ssr-tokens.ts` is present
 * in the returned object, `null` where the underlying data is absent, so a
 * consumer that iterates the registry never hits a missing key.
 *
 * @param {RawSummaryData} raw - From {@link collectSummaryData}.
 * @param {GitlabSummary | null} [gitlab] - The GitLab.com half, summed into
 *   the code/docs figures; null leaves them GitHub-only.
 * @returns {Record<string, number | string | null>} Token → primitive.
 */
export function buildSummaryTokens(raw, gitlab = null) {
  /** @type {Record<string, number | string | null>} */
  const tokens = Object.fromEntries(
    Object.entries(GLOBAL_SUMMARY_TOKENS).map(([key, read]) => [
      key,
      read(raw, gitlab),
    ]),
  );

  const starsByRepo = new Map(raw.stars.map((row) => [row.repo, row]));
  const releaseByRepo = new Map(raw.releases.map((row) => [row.repo, row]));
  for (const repoId of ACTIVE_REPOS) {
    Object.assign(
      tokens,
      cardTokens(
        projectTokenId(repoId),
        starsByRepo.get(repoId),
        releaseByRepo.get(repoId),
      ),
    );
  }

  return tokens;
}

/**
 * Builds a fully-null summary (every card token declared, every value
 * `null`), the degraded state written only when NO previous summary exists
 * and the live fetch also failed, so a consumer sees "no data everywhere"
 * instead of a missing file.
 *
 * @returns {Record<string, number | string | null>} Token → `null` (mostly).
 */
export function buildNullSummary() {
  /** @type {Record<string, number | string | null>} */
  const tokens = Object.fromEntries(
    Object.keys(GLOBAL_SUMMARY_TOKENS).map((key) => [key, null]),
  );
  for (const repoId of ACTIVE_REPOS) {
    // No star row and no release: every value null, every row hidden.
    Object.assign(tokens, cardTokens(projectTokenId(repoId)));
  }
  return tokens;
}

/**
 * Writes `data` to `outPath` atomically (temp file + rename), creating the
 * parent directory if needed.
 *
 * @param {string} outPath - Absolute path to write.
 * @param {Record<string, unknown>} data - JSON-serializable payload.
 */
function writeJsonAtomic(outPath, data) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmpPath, outPath);
}

/**
 * When the previous summary last asked GitHub for releases, if it says.
 *
 * @param {string} outPath - Summary file path.
 * @returns {string | undefined} The ISO time of the attempt.
 */
function readLastReleasesTriedAt(outPath) {
  try {
    const at = JSON.parse(fs.readFileSync(outPath, "utf8"))?.releasesTriedAt;
    return typeof at === "string" ? at : undefined;
  } catch {
    return;
  }
}

/**
 * The previous summary file's GitLab half, if any.
 *
 * @param {string} outPath - Summary file path.
 * @returns {GitlabSummary | null} The last good half.
 */
function readLastGitlabHalf(outPath) {
  try {
    const previous = JSON.parse(fs.readFileSync(outPath, "utf8"));
    const half = previous?.gitlab;
    return half &&
      typeof half.merged === "number" &&
      Array.isArray(half.projects)
      ? half
      : null;
  } catch {
    return null;
  }
}

/**
 * Fetches the GitLab half, or reuses the last good one from `outPath` when
 * GitLab.com fails. Never throws.
 *
 * @param {string} root - Repository root.
 * @param {string} outPath - Summary file path (holds the last good half).
 * @param {(root: string) => Promise<GitlabSummary | null>} collectHalf - Collector.
 * @param {(line: string) => void} warn - Warning sink.
 * @returns {Promise<{gitlab: GitlabSummary | null, fresh: boolean}>} The half
 *   to publish, and whether it is fresh.
 */
async function resolveGitlabHalf(root, outPath, collectHalf, warn) {
  try {
    return { gitlab: await collectHalf(root), fresh: true };
  } catch (error) {
    const message = errorLine(error);
    const last = readLastGitlabHalf(outPath);
    warn(
      last
        ? `Could not refresh the GitLab.com half of the /projects summary (${message}). Reusing the last good one from ${last.fetchedAt}.`
        : `Could not refresh the GitLab.com half of the /projects summary (${message}) and none was saved before; the figures are GitHub-only until it succeeds.`,
    );
    return { gitlab: last, fresh: false };
  }
}

/**
 * @typedef {object} SummaryFile
 * @property {number} schemaVersion - Always 1.
 * @property {string} generatedAt - When InfluxDB last answered.
 * @property {string} [releasesAt] - When the releases were last read from
 *   GitHub, if later than `generatedAt`.
 * @property {string} [releasesTriedAt] - When GitHub was last asked for them,
 *   whether or not it answered: the hourly limit counts from here, so an
 *   outage of GitHub does not turn every run into a new request.
 * @property {Record<string, number | string | null>} tokens - The tokens.
 * @property {GitlabSummary | null} [gitlab] - The GitLab.com half.
 */

/**
 * Keeps the release lines of a summary InfluxDB could not refresh honest:
 * takes them from GitHub, or hides them once they are older than
 * {@link RELEASES_MAX_AGE_MS}. Everything else in the summary is untouched.
 * Never throws.
 *
 * @param {SummaryFile} summary - The last good summary.
 * @param {() => Promise<{repo: string, tag: string, ageDays: number}[]>} fetchReleases - GitHub reader.
 * @param {number} nowMs - Clock.
 * @param {(line: string) => void} warn - Warning sink.
 * @returns {Promise<SummaryFile>} The summary to keep: the same object when
 *   nothing changed.
 */
async function refreshReleasesOnly(summary, fetchReleases, nowMs, warn) {
  const triedAt = summary.releasesTriedAt ?? summary.releasesAt;
  if (triedAt && nowMs - Date.parse(triedAt) < RELEASES_REFRESH_MS) {
    return hideStaleReleases(summary, nowMs, null, warn);
  }
  const attempt = new Date(nowMs).toISOString();
  try {
    const releases = await fetchReleases();
    return {
      ...summary,
      releasesAt: attempt,
      releasesTriedAt: attempt,
      tokens: { ...summary.tokens, ...allReleaseTokens(releases) },
    };
  } catch (error) {
    const kept = hideStaleReleases(summary, nowMs, errorLine(error), warn);
    return { ...kept, releasesTriedAt: attempt };
  }
}

/**
 * Hides the release lines of a summary once the releases it holds are older
 * than {@link RELEASES_MAX_AGE_MS}, counted from the last successful read.
 *
 * @param {SummaryFile} summary - The summary to keep.
 * @param {number} nowMs - Clock.
 * @param {string | null} failure - Why GitHub was not read this run, or
 *   `null` when it was not asked.
 * @param {(line: string) => void} warn - Warning sink.
 * @returns {SummaryFile} The same object when nothing changes.
 */
function hideStaleReleases(summary, nowMs, failure, warn) {
  const readAt = summary.releasesAt ?? summary.generatedAt;
  const stale = nowMs - Date.parse(readAt) > RELEASES_MAX_AGE_MS;
  if (failure !== null) {
    warn(
      stale
        ? `Could not read the releases from GitHub (${failure}) and the last ones, from ${readAt}, are over a day old: the release lines are hidden.`
        : `Could not read the releases from GitHub (${failure}). Keeping the ones from ${readAt}.`,
    );
  }
  if (!stale) return summary;
  const hidden = allReleaseTokens([]);
  const alreadyHidden = Object.entries(hidden).every(
    ([key, value]) => summary.tokens[key] === value,
  );
  return alreadyHidden
    ? summary
    : { ...summary, tokens: { ...summary.tokens, ...hidden } };
}

/**
 * An error as one log line.
 *
 * @param {unknown} error - What was thrown.
 * @returns {string} Its message, with no line breaks or tabs.
 */
function errorLine(error) {
  return (error instanceof Error ? error.message : String(error)).replaceAll(
    /[\r\n\t]+/g,
    " ",
  );
}

/**
 * Refreshes the live /projects summary JSON at `outPath` (default
 * {@link DEFAULT_SUMMARY_PATH} under `root`).
 *
 * @param {object} [options] - Options.
 * @param {string} [options.root] - Repository root; defaults to `process.cwd()`.
 * @param {string} [options.outPath] - Absolute output path; overrides `root`-relative default.
 * @param {import('./influx.mjs').InfluxConfig} [options.config] - Connection
 *   settings; defaults to {@link resolveInfluxConfig}.
 * @param {(line: string) => void} [options.log] - Progress sink.
 * @param {(line: string) => void} [options.warn] - Warning sink.
 * @param {(config: import('./influx.mjs').InfluxConfig, root: string) => Promise<RawSummaryData>}
 *   [options.collect] - Overrides {@link collectSummaryData}; unit tests use
 *   this to avoid a real InfluxDB connection while exercising the real
 *   atomic-write / last-good-on-failure logic below.
 * @param {(root: string) => Promise<GitlabSummary | null>} [options.collectGitlab]
 *   Overrides {@link collectGitlabSummary} (tests).
 * @param {() => Promise<{repo: string, tag: string, ageDays: number}[]>} [options.fetchReleases]
 *   Overrides {@link fetchLatestReleases}, read only when InfluxDB fails (tests).
 * @param {() => number} [options.now] - Clock (tests).
 * @returns {Promise<{
 *   tokens: Record<string, number | string | null>,
 *   wrote: boolean,
 *   refreshed: boolean,
 * }>} The tokens now on disk; whether this call wrote the file at all
 *   (`false` when InfluxDB failed and the existing file was kept as it was;
 *   `true` when its releases alone were refreshed or hidden); and
 *   whether the tokens are FRESH live data (`false` for every fallback, so a
 *   caller (e.g. a systemd `OnFailure=`) can alert on `!refreshed` even
 *   though the file on disk is always valid JSON either way). A GitLab.com
 *   failure also leaves `refreshed` false, even though the GitHub half is
 *   fresh and the last good GitLab half was reused.
 */
export async function writeProjectsSummary({
  root = process.cwd(),
  outPath,
  config,
  log = () => {},
  warn = console.warn,
  collect = collectSummaryData,
  collectGitlab: collectGitlabHalf = collectGitlabSummary,
  fetchReleases = fetchLatestReleases,
  now = Date.now,
} = {}) {
  const resolvedOutPath = outPath ?? path.join(root, DEFAULT_SUMMARY_PATH);
  const resolvedConfig = config ?? resolveInfluxConfig();

  try {
    const raw = await collect(resolvedConfig, root);
    const { gitlab, fresh: gitlabFresh } = await resolveGitlabHalf(
      root,
      resolvedOutPath,
      collectGitlabHalf,
      warn,
    );
    const tokens = buildSummaryTokens(raw, gitlab);
    // InfluxDB has brought the releases up to date, so `releasesAt` goes;
    // the time GitHub was last asked stays, to keep its hourly limit when
    // InfluxDB fails again within the hour.
    const releasesTriedAt = readLastReleasesTriedAt(resolvedOutPath);
    writeJsonAtomic(resolvedOutPath, {
      schemaVersion: 1,
      generatedAt: new Date(now()).toISOString(),
      tokens,
      gitlab,
      ...(releasesTriedAt && { releasesTriedAt }),
    });
    log(
      `  ✓ Wrote ${resolvedOutPath} (${Object.keys(tokens).length} tokens, ` +
        `as_of ${String(tokens.PRJ_AS_OF)}, GitLab ${gitlabFresh ? "fresh" : "last good"})`,
    );
    return { tokens, wrote: true, refreshed: gitlabFresh };
  } catch (error) {
    const message = errorLine(error);
    const kept = fs.existsSync(resolvedOutPath);
    warn(
      kept
        ? `Could not refresh the /projects summary (${message}). Keeping the existing ${resolvedOutPath}.`
        : `Could not refresh the /projects summary (${message}) and no cached ` +
            `file exists. Writing a fully-null summary so consumers see "no data" ` +
            "rather than a missing file.",
    );
    /** @type {SummaryFile} */
    const last = kept
      ? JSON.parse(fs.readFileSync(resolvedOutPath, "utf8"))
      : {
          schemaVersion: 1,
          generatedAt: new Date(now()).toISOString(),
          tokens: buildNullSummary(),
        };
    const summary = await refreshReleasesOnly(last, fetchReleases, now(), warn);
    const wrote = !kept || summary !== last;
    if (wrote) writeJsonAtomic(resolvedOutPath, summary);
    if (summary.releasesAt !== last.releasesAt) {
      log("  ✓ Refreshed the releases alone, from GitHub");
    }
    return { tokens: summary.tokens, wrote, refreshed: false };
  }
}

// Allow `node scripts/ghc/write-summary.mjs` to run standalone. In
// production the systemd timer sets GHC_SUMMARY_PATH to the file nginx
// serves on /stats/projects (/var/lib/jmrp.io/ghc/projects-summary.json).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { refreshed } = await writeProjectsSummary({
    outPath: process.env.GHC_SUMMARY_PATH || undefined,
    log: (line) => console.log(line),
    warn: (line) => console.warn(line),
  });
  process.exit(refreshed ? 0 : 1);
}
