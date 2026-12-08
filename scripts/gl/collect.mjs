/**
 * Collects the owner's GitLab.com contributions: authored merge requests and
 * issues, the public projects they landed in (with star counts), and the
 * GitLab achievements on the profile.
 *
 * Privacy boundary, mirroring the GitHub side's roster allowlist: the token
 * belongs to the owner and can read private projects he is a member of, so
 * an item is kept only when its project answers `visibility: "public"`; a
 * confidential issue is dropped at normalization; and the owner's own
 * namespaces (`contributions.yaml` `gitlab.excludeNamespaces`, his GitHub
 * mirrors) never count as contributions to someone else's project.
 *
 * @module
 */

import { runWithConcurrency } from "../utils/concurrency.mjs";
import {
  isOwnNamespace,
  normalizeAchievement,
  normalizeItem,
} from "./normalize.mjs";

/** How many GitLab requests may run at once. */
const CONCURRENCY = 3;

/**
 * @typedef {object} GitlabSettings
 * @property {string} username - GitLab username (`jmrp`).
 * @property {number} userId - Numeric user id, for `author_id`.
 * @property {string[]} excludeNamespaces - Own top-level namespaces.
 */

/**
 * @typedef {object} GitlabProject
 * @property {string} fullName - Full path.
 * @property {string} name - GitLab's display name.
 * @property {number | null} stars - `star_count`.
 * @property {string} webUrl
 * @property {string | null} [language] - The project's main language, the
 *   largest share GitLab detects; absent when details were not fetched.
 */

/**
 * @typedef {object} GitlabPart
 * @property {string} fetchedAt - ISO timestamp of this collection.
 * @property {string} username
 * @property {Omit<import('./normalize.mjs').GitlabLedgerItem, 'projectId'>[]} items
 *   Public, non-own items, newest created first.
 * @property {GitlabProject[]} projects - Every project an item belongs to.
 * @property {Omit<import('./normalize.mjs').GitlabAchievement, 'image'>[]} achievements
 */

/**
 * Fetches the public metadata of each project id, keeping only public ones.
 *
 * @param {import('./client.mjs').GitlabClient} client - API client.
 * @param {readonly number[]} ids - Distinct project ids.
 * @returns {Promise<Map<number, GitlabProject>>} Public projects by id.
 */
async function publicProjects(client, ids) {
  const rows = await runWithConcurrency(
    ids.map((id) => () => client.get(`/projects/${id}`)),
    CONCURRENCY,
  );
  const byId = new Map();
  for (const raw of rows) {
    const row = /** @type {Record<string, unknown>} */ (raw);
    if (row.visibility !== "public") continue;
    byId.set(Number(row.id), {
      fullName: String(row.path_with_namespace),
      name: String(row.name ?? row.path_with_namespace),
      stars: typeof row.star_count === "number" ? row.star_count : null,
      webUrl: String(row.web_url),
    });
  }
  return byId;
}

/** A GitLab full path as it may appear inside a GraphQL string literal. */
const SAFE_FULL_PATH = /^[\w.-]+(?:\/[\w.-]+)+$/;

/**
 * @typedef {object} ProjectDetails
 * @property {string | null} language - Largest-share language, if any.
 * @property {Map<number, {additions: number, deletions: number,
 *   changedFiles: number}>} sizes - Diff size of each asked merge request,
 *   by iid; an MR GitLab reports with no files (a closed one whose source
 *   branch is gone) is left out, so it reads as unknown, not as empty.
 */

/**
 * Merge requests named per details query. GitLab answers at most 100 nodes
 * per connection, and an `iids` list longer than that pushes the query past
 * its complexity limit (250 for an authenticated request): with 105 iids in
 * gitlab-org/gitlab it measured 464, the query failed, and from 2026-10-29
 * every collection fell back to the fixture for the whole GitLab.com part.
 * 100 iids measured within the limit.
 */
const MR_IIDS_PER_QUERY = 100;

/**
 * The GraphQL queries for one project: its main language and the diff size
 * of the owner's merge requests there, the same three numbers the GitHub
 * side carries (`additions`, `deletions`, `changed_files`).
 * `diffStatsSummary` is GitLab's own count, so no diff is downloaded. One
 * query up to {@link MR_IIDS_PER_QUERY} merge requests, one more per batch
 * beyond that; only the first asks for the languages.
 *
 * @param {import('./client.mjs').GitlabClient} client - API client.
 * @param {string} fullPath - Project full path.
 * @param {readonly number[]} iids - Merge request iids in that project.
 * @returns {Promise<ProjectDetails>} The details.
 */
export async function getProjectDetails(client, fullPath, iids) {
  if (!SAFE_FULL_PATH.test(fullPath)) {
    throw new Error(`refusing to query unsafe GitLab path: ${fullPath}`);
  }
  const batches = [];
  for (let start = 0; start < iids.length; start += MR_IIDS_PER_QUERY) {
    batches.push(iids.slice(start, start + MR_IIDS_PER_QUERY));
  }
  if (batches.length === 0) batches.push([]);

  const responses = await runWithConcurrency(
    batches.map((batch, index) => () => {
      const iidList = batch.map((iid) => `"${Number(iid)}"`).join(",");
      const mrs =
        batch.length > 0
          ? `mergeRequests(iids:[${iidList}],first:${MR_IIDS_PER_QUERY}){nodes{iid diffStatsSummary{additions deletions fileCount}}}`
          : "";
      const languages = index === 0 ? "languages{name share} " : "";
      return client.graphql(
        `{project(fullPath:"${fullPath}"){${languages}${mrs}}}`,
      );
    }),
    CONCURRENCY,
  );
  const projects = responses.map(
    (data) =>
      /** @type {{languages?: {name?: string, share?: number}[],
       *   mergeRequests?: {nodes?: {iid?: string, diffStatsSummary?:
       *   {additions?: number, deletions?: number, fileCount?: number} | null}[]}} | null} */ (
        data.project
      ),
  );
  const top = (projects[0]?.languages ?? []).toSorted(
    (a, b) => (b.share ?? 0) - (a.share ?? 0),
  )[0];
  const sizes = new Map();
  /** @type {{iid: number, additions: number, deletions: number}[]} */
  const noFileCount = [];
  for (const node of projects.flatMap(
    (project) => project?.mergeRequests?.nodes ?? [],
  )) {
    const stats = node.diffStatsSummary;
    if (!stats) continue;
    const size = {
      iid: Number(node.iid),
      additions: Number(stats.additions ?? 0),
      deletions: Number(stats.deletions ?? 0),
    };
    if (stats.fileCount) {
      sizes.set(size.iid, {
        additions: size.additions,
        deletions: size.deletions,
        changedFiles: Number(stats.fileCount),
      });
    } else if (size.additions + size.deletions > 0) {
      noFileCount.push(size);
    }
  }
  // GitLab answers some merged merge requests with their lines but a
  // fileCount of 0 (gitlab-runner !7679: +651 -11, fileCount 0, while the
  // merge request and its squash commit touch 4 files). Skipping them, as
  // this did until 2026-12-08, left 16 of 408 merged MRs with no size and
  // made every series that holds one count short. The REST `changes_count` of
  // the same merge request has the file count; one request each, and only
  // for these. A request that fails leaves that one without a size, as
  // before, instead of failing the collection.
  const counted = await runWithConcurrency(
    noFileCount.map((size) => async () => {
      try {
        const mr = /** @type {{changes_count?: string | null}} */ (
          await client.get(
            `/projects/${encodeURIComponent(fullPath)}/merge_requests/${size.iid}`,
          )
        );
        return { ...size, changedFiles: parseChangesCount(mr.changes_count) };
      } catch {
        return { ...size, changedFiles: null };
      }
    }),
    CONCURRENCY,
  );
  for (const { iid, changedFiles, ...lines } of counted) {
    if (changedFiles !== null) sizes.set(iid, { ...lines, changedFiles });
  }
  return { language: top?.name ?? null, sizes };
}

/**
 * The file count in a REST `changes_count`: a decimal string, "1000+" past
 * GitLab's diff limit (read as 1000, a floor), or null while the diff is
 * still being prepared.
 *
 * @param {string | null | undefined} value - The `changes_count` field.
 * @returns {number | null} The count, or null when there is none.
 */
export function parseChangesCount(value) {
  const match = /^(\d+)\+?$/.exec(String(value ?? "").trim());
  const count = match ? Number(match[1]) : 0;
  return count > 0 ? count : null;
}

/**
 * The GitLab achievements on the profile, image URL included (the badge
 * downloader needs it; the dataset writer drops it).
 *
 * @param {import('./client.mjs').GitlabClient} client - API client.
 * @param {string} username - GitLab username.
 * @returns {Promise<import('./normalize.mjs').GitlabAchievement[]>} Rows.
 */
export async function getGitlabAchievements(client, username) {
  if (!/^[\w.-]+$/.test(username)) throw new Error("bad GitLab username");
  const data = await client.graphql(
    `{user(username:"${username}"){userAchievements{nodes{createdAt achievement{name description avatarUrl namespace{fullPath}}}}}}`,
  );
  const user = /** @type {{userAchievements?: {nodes?: unknown[]}} | null} */ (
    data.user
  );
  return (user?.userAchievements?.nodes ?? [])
    .map((node) =>
      normalizeAchievement(
        /** @type {Parameters<typeof normalizeAchievement>[0]} */ (node),
      ),
    )
    .filter((row) => row !== null);
}

/**
 * Collects authored MRs (and optionally issues and achievements).
 *
 * @param {import('./client.mjs').GitlabClient} client - API client.
 * @param {GitlabSettings} settings - From `contributions.yaml`.
 * @param {{withIssues?: boolean, withAchievements?: boolean,
 *   withDetails?: boolean}} [what] - Which extra families to fetch; the live
 *   summary needs none. `withDetails` adds each project's language and each
 *   merge request's diff size, one GraphQL query per project.
 * @returns {Promise<GitlabPart & {rawAchievements: import('./normalize.mjs').GitlabAchievement[]}>}
 *   The collected part; `rawAchievements` still carries image URLs.
 */
export async function collectGitlab(
  client,
  settings,
  { withIssues = true, withAchievements = true, withDetails = true } = {},
) {
  const params = { author_id: settings.userId, scope: "all", state: "all" };
  // Since 2026-11-09 GitLab.com answers `/issues?scope=all` with 400 ("Use
  // `created_by_me` or `assigned_to_me`, or query a specific group or
  // project"); `/merge_requests` still takes it. The read token is the
  // author's own, so `created_by_me` is the same set; `author_id` stays, so a
  // token of another account returns nothing instead of that account's issues.
  const issueParams = { ...params, scope: "created_by_me" };
  const [mrs, issues, rawAchievements] = await runWithConcurrency(
    [
      () => client.getAll("/merge_requests", params),
      async () => (withIssues ? client.getAll("/issues", issueParams) : []),
      async () =>
        withAchievements
          ? getGitlabAchievements(client, settings.username)
          : [],
    ],
    CONCURRENCY,
  );

  const candidates = [
    ...mrs.map((row) =>
      normalizeItem(
        /** @type {Record<string, unknown>} */ (row),
        "pull_request",
      ),
    ),
    ...issues.map((row) =>
      normalizeItem(/** @type {Record<string, unknown>} */ (row), "issue"),
    ),
  ].filter(
    (item) =>
      item !== null &&
      !isOwnNamespace(item.fullName, settings.excludeNamespaces),
  );

  const projectsById = await publicProjects(client, [
    ...new Set(candidates.map((item) => item.projectId)),
  ]);

  const kept = candidates
    .filter((item) => projectsById.has(item.projectId))
    .map(({ projectId, ...item }) => ({
      ...item,
      // The path the project answers today wins over the one in the URL.
      fullName: projectsById.get(projectId)?.fullName ?? item.fullName,
    }));

  /** @type {Map<string, ProjectDetails>} */
  const details = new Map();
  if (withDetails) {
    const paths = [...projectsById.values()].map((p) => p.fullName);
    const rows = await runWithConcurrency(
      paths.map(
        (fullPath) => () =>
          getProjectDetails(
            client,
            fullPath,
            kept
              .filter(
                (item) =>
                  item.fullName === fullPath && item.kind === "pull_request",
              )
              .map((item) => item.number),
          ),
      ),
      CONCURRENCY,
    );
    paths.forEach((fullPath, index) => details.set(fullPath, rows[index]));
    for (const project of projectsById.values()) {
      project.language = details.get(project.fullName)?.language ?? null;
    }
  }

  const items = kept
    .map((item) => {
      const size =
        item.kind === "pull_request"
          ? details.get(item.fullName)?.sizes.get(item.number)
          : undefined;
      return {
        ...item,
        additions: size?.additions ?? null,
        deletions: size?.deletions ?? null,
        changedFiles: size?.changedFiles ?? null,
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    fetchedAt: new Date().toISOString(),
    username: settings.username,
    items,
    projects: [...projectsById.values()].sort((a, b) =>
      a.fullName.localeCompare(b.fullName),
    ),
    achievements: rawAchievements.map(({ image: _image, ...row }) => row),
    rawAchievements,
  };
}
