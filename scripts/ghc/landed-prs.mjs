/**
 * Pull requests a project landed itself and then closed.
 *
 * Some projects do not merge on GitHub: Espressif reviews a pull request
 * there, applies the change to its internal repository, pushes the resulting
 * commit and closes the pull request. GitHub calls it closed, so ghchronicle
 * stores it as not merged, although the commit is in the project under the
 * contributor's name (espressif/esp-nimble#134 and #138, 2026-12-29).
 *
 * This module finds those pull requests, so that the queries in
 * `queries.mjs` count them as merged. One is landed when all of these hold:
 *
 * 1. it is closed and not merged;
 * 2. somebody with write access to the repository (owner, member or
 *    collaborator), other than the account, names a commit in a comment;
 * 3. that commit's author is the account;
 * 4. that commit is in the pull request's base branch or in the default
 *    branch. GitHub also serves the commits of a pull request that never
 *    landed, so finding the commit proves nothing by itself;
 * 5. that commit did not come in through another, merged pull request, and
 *    no other landed pull request already counts it.
 *
 * It reads GitHub's public REST API and needs no token: one search per
 * refresh, plus a few requests per pull request that is new or changed
 * since its last verdict. Verdicts are kept in a file, shared by the build
 * and the /projects summary timer, and refreshed at most once an hour. When
 * GitHub does not answer, the last verdicts stand.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { ghHeaders } from "../download-sources.mjs";
import { OWN_REPOS_ELSEWHERE, OWNER } from "./roster.mjs";

/** Verdicts file on the production host; override with `GHC_LANDED_PRS`. */
export const DEFAULT_LANDED_PATH = "/var/lib/jmrp.io/ghc/landed-prs.json";

/** GitHub is asked again only once the last attempt is this old. */
const REFRESH_MS = 3_600_000;

/** Per-request timeout. */
const TIMEOUT_MS = 15_000;

/** GitHub's maximum page size. */
const PER_PAGE = 100;

/** Commits checked per pull request, a bound on the requests one costs. */
const MAX_COMMITS_PER_PR = 5;

/** `author_association` values that come with write access. */
const MAINTAINERS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/**
 * @typedef {object} Verdict
 * @property {string} updatedAt - The pull request's `updated_at` when judged.
 * @property {string | null} commit - The landed commit's SHA, or null.
 */

/**
 * @typedef {object} LandedState
 * @property {string} [triedAt] - When GitHub was last asked.
 * @property {Record<string, Verdict>} verdicts - By `owner/repo#number`.
 */

/**
 * The commit hashes a comment names, in order, each once. A bare number or a
 * plain word that happens to be hexadecimal is not one.
 *
 * @param {string} text - Comment body.
 * @returns {string[]} Full or abbreviated hashes, lowercase.
 */
export function commitHashesIn(text) {
  const words = text.toLowerCase().match(/\b[0-9a-f]{7,40}\b/g) ?? [];
  return [...new Set(words)].filter((w) => /\d/.test(w) && /[a-f]/.test(w));
}

/**
 * GETs one GitHub API path.
 *
 * @param {string} apiPath - Path after the host, with its query.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @param {readonly number[]} [absent] - Statuses that mean "no such thing".
 * @returns {Promise<any>} The parsed body, or null for an `absent` status.
 */
async function getJson(apiPath, fetchImpl, absent = []) {
  const res = await fetchImpl(`https://api.github.com${apiPath}`, {
    headers: ghHeaders(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (absent.includes(res.status)) return null;
  if (!res.ok) throw new Error(`GitHub ${apiPath}: ${res.status}`);
  return res.json();
}

/**
 * Every public pull request of the account, outside its own repositories,
 * that is closed and not merged.
 *
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<{repo: string, number: number, comments: number, updatedAt: string}[]>} The candidates.
 */
async function searchClosedUnmerged(fetchImpl) {
  const own = OWN_REPOS_ELSEWHERE.map((repo) => ` -repo:${repo}`).join("");
  const query = encodeURIComponent(
    `is:pr is:public is:closed is:unmerged author:${OWNER} -user:${OWNER}${own}`,
  );
  const found = [];
  for (let page = 1; ; page += 1) {
    const body = await getJson(
      `/search/issues?q=${query}&per_page=${PER_PAGE}&page=${page}`,
      fetchImpl,
    );
    if (!Array.isArray(body?.items) || body.incomplete_results) {
      throw new Error("GitHub search: incomplete answer");
    }
    for (const item of body.items) {
      found.push({
        repo: String(item.repository_url).split("/repos/", 2)[1],
        number: item.number,
        comments: item.comments,
        updatedAt: item.updated_at,
      });
    }
    if (body.items.length < PER_PAGE) return found;
  }
}

/**
 * Whether a commit is in a branch.
 *
 * @param {string} repo - `owner/repo`.
 * @param {string} branch - Branch name.
 * @param {string} sha - Commit.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<boolean>} True when the branch contains it.
 */
async function isInBranch(repo, branch, sha, fetchImpl) {
  const range = `${encodeURIComponent(branch)}...${sha}`;
  const diff = await getJson(
    `/repos/${repo}/compare/${range}?per_page=1`,
    fetchImpl,
    [404],
  );
  return diff?.status === "behind" || diff?.status === "identical";
}

/**
 * The commit a closed pull request was landed as, if it was.
 *
 * @param {{repo: string, number: number, comments: number}} pr - Candidate.
 * @param {ReadonlySet<string>} taken - Commits other pull requests count.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<string | null>} Its full SHA, or null.
 */
async function findLandedCommit(pr, taken, fetchImpl) {
  if (pr.comments === 0) return null;
  // The last page: the note that a change landed comes when it closes.
  const page = Math.ceil(pr.comments / PER_PAGE);
  const comments = await getJson(
    `/repos/${pr.repo}/issues/${pr.number}/comments?per_page=${PER_PAGE}&page=${page}`,
    fetchImpl,
  );
  const hashes = comments
    .filter(
      (c) =>
        MAINTAINERS.has(c.author_association) &&
        c.user?.login !== OWNER &&
        c.user?.type !== "Bot",
    )
    .toReversed()
    .flatMap((c) => commitHashesIn(c.body ?? ""));

  for (const hash of [...new Set(hashes)].slice(0, MAX_COMMITS_PER_PR)) {
    // 404 and 422: a hash of another repository, or not a commit at all.
    const commit = await getJson(
      `/repos/${pr.repo}/commits/${hash}`,
      fetchImpl,
      [404, 422],
    );
    if (commit?.author?.login !== OWNER || taken.has(commit.sha)) continue;
    const { base } = await getJson(
      `/repos/${pr.repo}/pulls/${pr.number}`,
      fetchImpl,
    );
    const branches = new Set([base.ref, base.repo.default_branch]);
    let landed = false;
    for (const branch of branches) {
      landed ||= await isInBranch(pr.repo, branch, commit.sha, fetchImpl);
    }
    if (!landed) continue;
    const pulls = await getJson(
      `/repos/${pr.repo}/commits/${commit.sha}/pulls`,
      fetchImpl,
    );
    if (pulls.some((p) => p.merged_at && p.number !== pr.number)) continue;
    return commit.sha;
  }
  return null;
}

/**
 * Brings the verdicts up to date. Pull requests that left the search
 * (reopened, or merged after all) lose theirs; an unchanged one keeps it and
 * costs no request.
 *
 * @param {Record<string, Verdict>} previous - Verdicts so far.
 * @param {typeof fetch} fetchImpl - Injectable `fetch`.
 * @returns {Promise<{verdicts: Record<string, Verdict>, error: unknown}>} The
 *   new verdicts, and what stopped the pass early, if anything: the pull
 *   requests judged before it keep their new verdict, the rest the old one.
 */
async function refreshVerdicts(previous, fetchImpl) {
  let candidates;
  try {
    candidates = await searchClosedUnmerged(fetchImpl);
  } catch (error) {
    return { verdicts: previous, error };
  }
  /** @type {Record<string, Verdict>} */
  const verdicts = {};
  const pending = [];
  for (const pr of candidates) {
    const key = `${pr.repo}#${pr.number}`;
    if (previous[key]) verdicts[key] = previous[key];
    if (previous[key]?.updatedAt !== pr.updatedAt) pending.push({ key, pr });
  }
  for (const { key, pr } of pending) {
    const taken = new Set(
      Object.entries(verdicts)
        .filter(([other, v]) => other !== key && v.commit)
        .map(([, v]) => v.commit),
    );
    try {
      const commit = await findLandedCommit(pr, taken, fetchImpl);
      verdicts[key] = { updatedAt: pr.updatedAt, commit };
    } catch (error) {
      return { verdicts, error };
    }
  }
  return { verdicts, error: null };
}

/**
 * Reads the verdicts file.
 *
 * @param {string} filePath - Its path.
 * @returns {LandedState} The state; empty when there is no usable file.
 */
function readState(filePath) {
  try {
    const state = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return state?.verdicts && typeof state.verdicts === "object"
      ? state
      : { verdicts: {} };
  } catch {
    return { verdicts: {} };
  }
}

/**
 * Writes the verdicts file atomically (temp file and rename).
 *
 * @param {string} filePath - Its path.
 * @param {LandedState} state - What to keep.
 */
function writeState(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(tmpPath, filePath);
}

/**
 * An error as one log line.
 *
 * @param {unknown} error - What was thrown.
 * @returns {string} Its message, on one line.
 */
function errorLine(error) {
  const text = error instanceof Error ? error.message : String(error);
  return text.replaceAll(/\s+/g, " ");
}

/**
 * The account's landed pull requests, `owner/repo#number` to commit SHA.
 * Asks GitHub when the last attempt is over an hour old. Never throws:
 * without GitHub, or without a writable file, it answers with what it knows.
 *
 * @param {object} [options] - Options.
 * @param {string} [options.filePath] - Verdicts file.
 * @param {typeof fetch} [options.fetchImpl] - Injectable `fetch`, for tests.
 * @param {number} [options.nowMs] - Clock, for tests.
 * @param {(line: string) => void} [options.warn] - Warning sink.
 * @returns {Promise<Map<string, string>>} The landed pull requests.
 */
export async function loadLandedPrs({
  filePath = process.env.GHC_LANDED_PRS || DEFAULT_LANDED_PATH,
  fetchImpl = fetch,
  nowMs = Date.now(),
  warn = console.warn,
} = {}) {
  let { triedAt, verdicts } = readState(filePath);
  if (!triedAt || nowMs - Date.parse(triedAt) >= REFRESH_MS) {
    const result = await refreshVerdicts(verdicts, fetchImpl);
    verdicts = result.verdicts;
    if (result.error) {
      warn(
        `Could not finish looking for landed pull requests (${errorLine(result.error)}). Keeping the last verdicts for the rest.`,
      );
    }
    try {
      writeState(filePath, {
        triedAt: new Date(nowMs).toISOString(),
        verdicts,
      });
    } catch (error) {
      warn(`Could not save the landed pull requests (${errorLine(error)}).`);
    }
  }
  return new Map(
    Object.entries(verdicts)
      .filter(([, v]) => v.commit)
      .map(([key, v]) => [key, v.commit]),
  );
}
