/**
 * Latest stable release per project, read from GitHub's public REST API.
 *
 * The /projects summary normally reads releases from the ghchronicle
 * InfluxDB (`getLatestRelease` in `queries.mjs`). While that server is off,
 * `write-summary.mjs` takes them from here instead, so a card never keeps
 * announcing a release that a newer one has replaced. Same rows, same rule:
 * newest publication, prereleases excluded, ties broken by version.
 *
 * No token is needed: a call costs one request per repository (more only
 * for a repository whose last 100 releases are all prereleases), and
 * `write-summary.mjs` makes it at most once an hour, under GitHub's 60
 * unauthenticated requests an hour.
 *
 * @module
 */

import { ghHeaders } from "../download-sources.mjs";
import { pickLatestReleases, releaseAgeDays } from "./queries.mjs";
import { ACTIVE_REPOS, OWNER } from "./roster.mjs";

/** Releases per page, GitHub's maximum. */
const RELEASES_PER_PAGE = 100;

/**
 * Pages read per repository while no stable release has turned up. A bound,
 * so that a repository of prereleases alone cannot spend the hourly quota.
 */
const MAX_PAGES = 5;

/** Per-request timeout. */
const TIMEOUT_MS = 15_000;

/**
 * Fetches one repository's published stable releases.
 *
 * @param {string} repo - Bare repository name under {@link OWNER}.
 * @param {number} nowMs - Clock, for the age.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<{repo: string, tag: string, publishedAt: string, ageDays: number}[]>} Its releases.
 */
async function fetchStableReleases(repo, nowMs, fetchImpl) {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const releases = await fetchReleasePage(repo, page, fetchImpl);
    const stable = releases
      .filter((r) => !r.draft && !r.prerelease && r.published_at)
      .map((r) => ({
        repo,
        tag: String(r.tag_name),
        publishedAt: new Date(r.published_at).toISOString(),
        ageDays: releaseAgeDays(r.published_at, nowMs),
      }));
    // GitHub lists the newest first, so the first page that holds a stable
    // release holds the newest one; a short page is the last.
    if (stable.length > 0 || releases.length < RELEASES_PER_PAGE) return stable;
  }
  // Every page read was full of prereleases: the list goes on, so this is
  // not proof that the repository has no stable release.
  throw new Error(
    `GitHub ${repo} releases: no stable release in the first ${MAX_PAGES * RELEASES_PER_PAGE}`,
  );
}

/**
 * One page of a repository's releases, as GitHub returns them.
 *
 * @param {string} repo - Bare repository name under {@link OWNER}.
 * @param {number} page - Page number, from 1.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<{tag_name: string, published_at: string | null, draft: boolean, prerelease: boolean}[]>} The page.
 */
async function fetchReleasePage(repo, page, fetchImpl) {
  const res = await fetchImpl(
    `https://api.github.com/repos/${OWNER}/${repo}/releases?per_page=${RELEASES_PER_PAGE}&page=${page}`,
    { headers: ghHeaders(), signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`GitHub ${repo} releases: ${res.status}`);
  const releases = await res.json();
  if (!Array.isArray(releases)) {
    throw new TypeError(`GitHub ${repo} releases: not a list`);
  }
  return releases;
}

/**
 * Latest stable release of every given repository, in the shape
 * `getLatestRelease` returns. All or nothing: one failed request rejects,
 * so a caller never mistakes "GitHub did not answer" for "no release".
 *
 * @param {readonly string[]} [repos] - Repositories; defaults to `ACTIVE_REPOS`.
 * @param {object} [options] - Options.
 * @param {number} [options.nowMs] - Clock, for tests.
 * @param {typeof fetch} [options.fetchImpl] - Injectable `fetch`, for tests.
 * @returns {Promise<{repo: string, tag: string, publishedAt: string, ageDays: number}[]>}
 *   One row per repository that has a stable release.
 */
export async function fetchLatestReleases(
  repos = ACTIVE_REPOS,
  { nowMs = Date.now(), fetchImpl = fetch } = {},
) {
  const rows = await Promise.all(
    repos.map((repo) => fetchStableReleases(repo, nowMs, fetchImpl)),
  );
  return pickLatestReleases(rows.flat());
}
