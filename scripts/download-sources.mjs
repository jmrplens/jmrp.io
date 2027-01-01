/**
 * Distribution channels of the owner's public projects and the download
 * counters they expose, fetched at build time.
 *
 * One module because three consumers need the SAME number: the pre-build
 * integration that writes `src/data/downloads.json` (homepage terminal), the
 * Astro CV page, and the LaTeX CV generators (plain Node, hence `.mjs` with a
 * sibling `.d.mts`, the same arrangement as `cv/github-stats.mjs`). A project
 * shipped through more than one channel is the normal case, not the exception,
 * so combining them lives here rather than in each caller.
 *
 * @module
 */

import process from "node:process";

import { githubFullName } from "./ghc/roster.mjs";

const UA = "jmrp.io-build (https://jmrp.io/)";
const GITHUB_API = "https://api.github.com";

/** GitHub account that owns every project listed below. */
export const OWNER = "jmrplens";

/**
 * Per-project distribution channels, keyed by GitHub repository name: the
 * same key `projects.yaml` uses as `id` and the one a CV GitHub link resolves
 * to, so a project is looked up by one identifier everywhere.
 *
 * `releases` counts the cumulative `download_count` of every release asset
 * that is a distributable artifact (see {@link isVerificationAsset} for what
 * is excluded and why); `docker` sums the cumulative `pull_count` of each
 * Docker Hub image; `nuget` sums the lifetime `totalDownloads` of each NuGet
 * package id; `conda` sums the lifetime `ndownloads` anaconda.org reports for
 * every file (one per version and build) of each conda-forge package.
 *
 * `nuget` names ONLY the meta package. The GitLab, libgen and Arcane servers each
 * publish seven ids, the meta package plus one per runtime identifier, and a single
 * `dotnet tool install` pulls the meta package AND exactly one runtime
 * package, so summing all seven would count one install at least twice. The
 * meta id is the one a reader installs and the only one that answers the
 * question "how many installs", which is why the six others are left out.
 *
 * `manual` is a count that cannot be fetched: MathWorks answers 403 to any
 * scripted request, so the File Exchange figures are read by hand from the
 * submission pages and carry the date they were read. They only ever grow
 * (~11/month across the four submissions), so a stale value understates the
 * project rather than overstating it.
 *
 * Channels deliberately NOT counted, each for a different reason:
 *
 * - **Glama, grok-build.directory, mcp.so, the MCP Registry, mcp.jmrp.io**:
 *   listings and documentation pages, not distribution channels: none of
 *   them publishes a download counter. LobeHub is the only one with a number
 *   ("63 installs" on 2026-08-27), and an install of a hosted server is not a
 *   download of the software.
 * - **ghcr.io**: the images are mirrored there (`ghcr.io/jmrplens/*`), but the
 *   GitHub Packages API exposes no download count for containers (verified
 *   2026-08-27: the package objects have no such field).
 * - **Zenodo** (`gitlab-mcp-server`): the archive of each release exists and
 *   its API does report downloads, but the figure is 9 across all versions:
 *   an archive of record, not a way anyone installs this.
 * - **PyPI** (`phonometry`, `jmrplens-gitlab-mcp-server`): publishes no
 *   lifetime counter. `pypistats` only
 *   serves a rolling 180-day window (820 downloads without mirrors on
 *   2026-08-27), and folding a window into a cumulative total would let the
 *   published figure go DOWN between builds as the window rolls. `pepy.tech`
 *   does have a lifetime number but gates it behind an API key, and its
 *   free badge rounds to one significant figure ("2k"). phonometry is counted
 *   through conda-forge instead, whose counter is lifetime (since 2026-11-21).
 * - **npm**: the bare `gitlab-mcp-server` package belongs to a different
 *   author (`unadlib`), verified 2026-08-27. This owner's packages are the
 *   scoped `@jmrp.io/gitlab-mcp-server` and `@jmrp.io/libgen-mcp`, which
 *   /projects/ links to and which are NOT counted yet: npm's downloads API
 *   has no lifetime counter, only ranges of at most 18 months (a wider
 *   request is silently clamped), so a cumulative figure would need a ledger
 *   of its own. 150 for the GitLab server on 2026-09-10.
 * - **CrowdSec Hub** (`cs-routeros-bouncer`): its download buttons point at
 *   the project's GitHub release assets, so hub traffic is already inside the
 *   `releases` figure. Counting the hub too would double-count it.
 * - **`portainer-mcp-enhanced`**: an archived fork of `portainer/portainer-mcp`
 *   (287 asset downloads), not an authored project.
 */
export const DOWNLOAD_SOURCES = {
  "gitlab-mcp-server": {
    releases: true,
    docker: [`${OWNER}/gitlab-mcp-server`],
    // `dotnet tool` channel. The bare id belongs to this owner here, unlike on
    // npm (see the note above), so no scope or prefix is needed to name it.
    nuget: ["gitlab-mcp-server"],
  },
  "libgen-mcp": {
    releases: true,
    docker: [`${OWNER}/libgen-mcp`],
    // Same `dotnet tool` arrangement as the GitLab server since 2026-09-19:
    // one meta package plus one id per runtime, so only the meta id counts.
    nuget: ["libgen-mcp"],
  },
  "arcane-mcp": {
    releases: true,
    docker: [`${OWNER}/arcane-mcp`],
    // The same seven NuGet ids again, under the `jmrplens-` prefix; only the
    // meta package counts.
    nuget: ["jmrplens-arcane-mcp"],
  },
  // Two images: the in-router agent, which is the one a reader installs, and
  // the CLI that talks to it. Both are pulls of this project.
  mikroscope: {
    releases: true,
    docker: [`${OWNER}/mikroscope-agent`, `${OWNER}/mikroscope`],
  },
  ghchronicle: { releases: true, docker: [`${OWNER}/ghchronicle`] },
  // conda-forge only. Its GitHub Release carries the wheel and sdist PyPI
  // serves, which readers install from PyPI, and an SBOM (`.cdx.json`) that
  // isVerificationAsset does not know; PyPI keeps no lifetime counter.
  phonometry: { releases: false, docker: [], conda: ["phonometry"] },
  "cs-routeros-bouncer": { releases: true, docker: [] },
  "Cloudflare-DNS-Updater": { releases: true, docker: [] },
  "A-Lab": {
    releases: true,
    docker: [],
    manual: { source: "MATLAB Central File Exchange", count: 656 },
  },
  "LoVE-BASS": { releases: true, docker: [] },
  "TFG-TFM_EPS": { releases: true, docker: [] },
  SetFigPaper: {
    releases: false,
    docker: [],
    manual: { source: "MATLAB Central File Exchange", count: 263 },
  },
  FDTDexamples: {
    releases: false,
    docker: [],
    manual: { source: "MATLAB Central File Exchange", count: 215 },
  },
  CATT2Matlab: {
    releases: false,
    docker: [],
    manual: { source: "MATLAB Central File Exchange", count: 88 },
  },
};

/**
 * Date the {@link DOWNLOAD_SOURCES} `manual` counts were last read from the
 * File Exchange pages. Published in `downloads.json` so the staleness of a
 * hand-read number is visible rather than implied.
 */
export const MANUAL_COUNTS_VERIFIED_ON = "2026-08-27";

/**
 * Minimum download count a project must reach before its own figure is shown
 * next to it (CV metric badge, project card). Below this the number says
 * nothing flattering and invites the reader to do the comparison for us. The
 * grand total on the homepage still includes every project regardless.
 */
export const DOWNLOADS_DISPLAY_MIN = 1000;

/**
 * Filenames whose stem is a checksum manifest (`checksums.txt` and anything
 * built on top of it, such as `checksums.txt.sigstore.json`).
 *
 * `(?:\.|$)` rather than a word boundary: a real program could plausibly be
 * called `foo-checksums-tool.tar.gz`, and that is a download.
 */
const CHECKSUM_MANIFEST = /(?:^|[_-])checksums?(?:\.|$)/i;

/**
 * Extensions that only ever appear on a signature, attestation or SBOM.
 *
 * Most of these match nothing today; they are listed so that turning on
 * release signing or GitHub artifact attestations cannot silently re-inflate
 * the published figure. Kept as a second pattern rather than one alternation
 * because a single combined regex trips the lint rules `anchor-precedence`
 * and, once `bundle` is in the list, `regex-complexity` (21 > 20).
 */
const VERIFICATION_EXTENSION =
  /\.(?:asc|sig|pem|md5|sha\d+|bundle|sigstore\.json|spdx\.json|sbom\.json|intoto\.jsonl)$/i;

/**
 * Whether a release asset verifies a download instead of being one.
 *
 * A release ships the binary AND a `checksums.txt` next to it, and every
 * documented install fetches both, so counting the checksum counts the same
 * event twice. On the flagship project that is ~45 % of the raw release-asset
 * figure, which is why the published number counts distributable artifacts
 * only and the verification assets are reported in their own field.
 *
 * Validated against every distinct release-asset name the account has ever
 * published; see `scripts/download-sources.test.mjs`.
 *
 * Total on purpose: it answers `false` for anything that is not a string, so
 * it never decides on a payload it cannot read. Rejecting such a payload is
 * {@link readAssetDownloads}'s job, before this is ever called; inline the
 * call and a nameless asset silently becomes a download again.
 *
 * @param {string} name - The release asset filename.
 * @returns {boolean} True when the asset verifies a download instead of being one.
 */
export function isVerificationAsset(name) {
  return (
    typeof name === "string" &&
    (CHECKSUM_MANIFEST.test(name) || VERIFICATION_EXTENSION.test(name))
  );
}

/** @type {Map<string, Promise<{total:number, releases:number, excludedVerification:number, docker:number, nuget:number, conda:number, manual:number}>>} */
const cache = new Map();

/**
 * Builds GitHub API request headers (with auth when a token is available).
 *
 * The token is threaded in from the caller rather than read here only: the
 * pre-build integration gets it from Astro's loaded env, which is not
 * guaranteed to have reached `process.env` by the time the hook runs.
 *
 * @param {string} [token] - GitHub token; falls back to the environment.
 * @returns {Record<string, string>} Request headers.
 */
export function ghHeaders(token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": UA,
  };
  const auth = token || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  return headers;
}

/**
 * One release asset exactly as the GitHub API hands it over: nothing about it
 * is known until checked, which is what {@link readAssetDownloads} is for.
 *
 * @typedef {{id?: unknown, name?: unknown, download_count?: unknown}} ReleaseAsset
 */

/**
 * Fetches one page of a repository's releases. Throws on a non-OK response so
 * the caller can fall back.
 *
 * A body that is not an array (an error object, a malformed 200) yields `[]`,
 * which the caller reads as "no more pages", the same stop condition as an
 * empty page.
 *
 * @param {string} repo - Repository name under {@link OWNER}.
 * @param {number} page - 1-based page number.
 * @param {string} [token] - GitHub token; falls back to the environment.
 * @returns {Promise<Array<{assets?: ReleaseAsset[]}>>} The page's releases.
 */
async function fetchReleasesPage(repo, page, token) {
  const res = await fetch(
    `${GITHUB_API}/repos/${githubFullName(repo)}/releases?per_page=100&page=${page}`,
    { headers: ghHeaders(token), signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) throw new Error(`GitHub ${repo} releases: ${res.status}`);

  const releases = await res.json();
  return Array.isArray(releases) ? releases : [];
}

/**
 * Reads one release asset into the split, rejecting a payload the classifier
 * cannot judge.
 *
 * {@link isVerificationAsset} is a total predicate (it answers `false` for a
 * name that is missing or not a string), so an asset arriving without one
 * would be filed as a distributable artifact and inflate the published
 * figure, which is the exact error this split exists to remove.
 *
 * It throws rather than skipping the asset, the same call
 * {@link fetchDockerHubPulls} makes for a malformed body: the refresh stays
 * atomic, so the caller's catch keeps the last total that was fully
 * classifiable instead of persisting a quietly reduced one that no reader can
 * tell from a genuine drop. Throwing costs no build either: the only caller,
 * `setupDownloads`, catches, warns and leaves the previous `downloads.json`
 * exactly where it was.
 *
 * @param {ReleaseAsset} asset - One release asset, straight from the API.
 * @param {string} repo - Repository the asset belongs to, named in the error.
 * @returns {{count:number, verifies:boolean}} Its download count, and whether it verifies a download instead of being one.
 * @throws {TypeError} When the asset carries no usable name or count.
 */
function readAssetDownloads(asset, repo) {
  // Optional chaining because the array ENTRY is as unchecked as its fields: a
  // `null` asset has to fail with the same repo-naming error, not with a
  // destructuring crash no build log can trace back to a repository.
  const name = asset?.name;
  if (typeof name !== "string" || name.length === 0) {
    // The id is as unchecked as the name, so it is narrowed to a primitive
    // before it reaches the message. An object id would interpolate as
    // "[object Object]" (and `String()` would produce exactly the same
    // useless label), naming no asset at all; "?" at least does not pretend.
    const id = asset?.id;
    const label =
      typeof id === "number" || typeof id === "string" ? id.toString() : "?";
    throw new TypeError(
      `GitHub ${repo} releases: asset ${label} has no usable name`,
    );
  }
  // `download_count` is checked here too because a non-number would turn every
  // sum downstream into string concatenation, publishing nonsense rather than
  // merely an inflated figure.
  const count = asset.download_count ?? 0;
  if (typeof count !== "number" || !Number.isFinite(count)) {
    throw new TypeError(
      `GitHub ${repo} releases: asset ${name} has no usable download_count`,
    );
  }
  return { count, verifies: isVerificationAsset(name) };
}

/**
 * Splits the `download_count` of every asset on one page of releases into
 * distributable downloads and verification artifacts.
 *
 * @param {Array<{assets?: ReleaseAsset[]}>} releases - One page of releases.
 * @param {string} repo - Repository the page belongs to, named in any error.
 * @returns {{artifacts:number, verification:number}} Downloads of distributable assets, and of verification assets.
 * @throws {TypeError} When an asset carries no usable name or count.
 */
function sumPageDownloads(releases, repo) {
  let artifacts = 0;
  let verification = 0;
  for (const release of releases) {
    for (const asset of release.assets ?? []) {
      const { count, verifies } = readAssetDownloads(asset, repo);
      if (verifies) verification += count;
      else artifacts += count;
    }
  }
  return { artifacts, verification };
}

/**
 * Sums `download_count` across every release asset of a repo, following
 * pagination, split by whether the asset is a download or verifies one.
 * Throws on a non-OK response so the caller can fall back.
 *
 * @param {string} repo - Repository name under {@link OWNER}.
 * @param {string} [token] - GitHub token; falls back to the environment.
 * @returns {Promise<{artifacts:number, verification:number}>} Downloads of distributable assets, and of verification assets.
 * @throws {TypeError} When an asset carries no usable name or count.
 */
export async function fetchReleaseDownloads(repo, token) {
  let artifacts = 0;
  let verification = 0;
  for (let page = 1; page <= 20; page++) {
    const releases = await fetchReleasesPage(repo, page, token);
    if (releases.length === 0) break;

    const totals = sumPageDownloads(releases, repo);
    artifacts += totals.artifacts;
    verification += totals.verification;
    if (releases.length < 100) break; // last page
  }
  return { artifacts, verification };
}

/**
 * Reads the cumulative `pull_count` of a single Docker Hub image.
 *
 * @param {string} slug - `namespace/repository` slug.
 * @returns {Promise<number>} The image's pull count.
 */
export async function fetchDockerHubPulls(slug) {
  const res = await fetch(`https://hub.docker.com/v2/repositories/${slug}/`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Docker Hub ${slug}: ${res.status}`);

  // Optional chaining guards a null/malformed 200 body; throwing (rather than
  // returning 0) keeps the refresh atomic: the caller's catch then preserves
  // the last good total instead of persisting a partial one.
  const repo = await res.json();
  if (typeof repo?.pull_count !== "number") {
    throw new TypeError(`Docker Hub ${slug}: missing pull_count`);
  }
  return repo.pull_count;
}

/**
 * NuGet's public service index: the only entry point the registry documents as
 * stable. The search endpoint it points at is regional
 * (`azuresearch-usnc.nuget.org` at the time of writing), so resolving it here
 * rather than hardcoding the host keeps a change of routing from turning into
 * a silent 404 on every build.
 */
const NUGET_SERVICE_INDEX = "https://api.nuget.org/v3/index.json";

/**
 * The `SearchQueryService` endpoints NuGet's index has advertised (read
 * 2026-09-22): the one the index names is used, the first is the fallback.
 */
const NUGET_SEARCH_ENDPOINTS = [
  "https://azuresearch-usnc.nuget.org/query",
  "https://azuresearch-ussc.nuget.org/query",
];

/** @type {Promise<string> | undefined} Resolved search endpoint, once per process. */
let nugetSearch;

/**
 * Resolves the `SearchQueryService` endpoint from NuGet's service index.
 *
 * @returns {Promise<string>} Absolute URL of the search endpoint.
 * @throws {Error} When the index cannot be read or advertises no search service.
 */
function resolveNuGetSearch() {
  nugetSearch ??= (async () => {
    const res = await fetch(NUGET_SERVICE_INDEX, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`NuGet service index: ${res.status}`);

    const index = await res.json();
    const service = (index?.resources ?? []).find(
      (/** @type {{["@type"]?: unknown, ["@id"]?: unknown}} */ r) =>
        typeof r?.["@type"] === "string" &&
        r["@type"].startsWith("SearchQueryService") &&
        typeof r["@id"] === "string",
    );
    if (!service) throw new Error("NuGet service index: no SearchQueryService");
    // The endpoint comes from a document fetched over the network, so it is
    // never used as such: the index only selects one of the endpoints this
    // file knows, and the request goes to that literal. An index advertising
    // an unknown host cannot point the build anywhere.
    const advertised = String(service["@id"]).replace(/\/$/, "");
    return (
      NUGET_SEARCH_ENDPOINTS.find((known) => known === advertised) ??
      NUGET_SEARCH_ENDPOINTS[0]
    );
  })();
  // Don't cache a rejection: a later caller should be able to retry.
  nugetSearch.catch(() => {
    nugetSearch = undefined;
  });
  return nugetSearch;
}

/**
 * Reads the lifetime download count of one package out of a search response.
 *
 * Split from the request for the same reason {@link readAssetDownloads} is: it
 * is the part that decides whether a payload can be believed, and it throws
 * rather than returning 0 so the caller's catch keeps the last good total
 * instead of publishing a quietly reduced one.
 *
 * The id is matched case-insensitively against the results instead of trusting
 * the first: `q=packageid:` is a query, not a lookup, and a registry that ever
 * answers it with a near match must not have that near match counted.
 *
 * @param {unknown} body - Parsed search response.
 * @param {string} id - Package id that was asked for.
 * @returns {number} The package's lifetime download count.
 * @throws {TypeError} When the package is absent or carries no usable count.
 */
export function readNuGetTotal(body, id) {
  const results =
    /** @type {{data?: Array<{id?: unknown, totalDownloads?: unknown}>}} */ (
      body
    )?.data;
  const match = (Array.isArray(results) ? results : []).find(
    (entry) =>
      typeof entry?.id === "string" &&
      entry.id.toLowerCase() === id.toLowerCase(),
  );
  if (!match) {
    throw new TypeError(`NuGet ${id}: the registry lists no such package`);
  }
  const total = match.totalDownloads;
  if (typeof total !== "number" || !Number.isFinite(total)) {
    throw new TypeError(`NuGet ${id}: missing totalDownloads`);
  }
  return total;
}

/**
 * Reads the lifetime download count of a single NuGet package.
 *
 * @param {string} id - Package id, e.g. `gitlab-mcp-server`.
 * @returns {Promise<number>} The package's lifetime download count.
 * @throws {TypeError} When the package is absent or carries no usable count.
 */
export async function fetchNuGetDownloads(id) {
  const search = await resolveNuGetSearch();
  const url =
    `${search}?q=packageid:${encodeURIComponent(id)}` +
    "&prerelease=true&semVerLevel=2.0.0";
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`NuGet ${id}: ${res.status}`);

  return readNuGetTotal(await res.json(), id);
}

/**
 * Reads the lifetime download count of one conda-forge package out of the
 * package record anaconda.org serves: the sum of `ndownloads` over every file,
 * one file per version and build.
 *
 * Split from the request, as {@link readNuGetTotal} is, so the part that
 * decides whether a payload can be believed is tested on its own. It throws
 * rather than returning 0, so the caller keeps the last good total.
 *
 * @param {unknown} body - Parsed package record.
 * @param {string} name - Package name that was asked for.
 * @returns {number} The package's lifetime download count.
 * @throws {TypeError} When the record is for another package, lists no file,
 *   or a file carries no usable count.
 */
export function readCondaForgeTotal(body, name) {
  const record =
    /** @type {{name?: unknown, owner?: {login?: unknown}, files?: Array<{ndownloads?: unknown}>}} */ (
      body
    );
  if (record?.name !== name || record?.owner?.login !== "conda-forge") {
    throw new TypeError(
      `conda-forge ${name}: the record is for another package`,
    );
  }
  const files = Array.isArray(record.files) ? record.files : [];
  if (files.length === 0) {
    throw new TypeError(`conda-forge ${name}: the record lists no file`);
  }
  let total = 0;
  for (const file of files) {
    const count = file?.ndownloads;
    if (
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0
    ) {
      throw new TypeError(`conda-forge ${name}: a file carries no ndownloads`);
    }
    total += count;
  }
  return total;
}

/**
 * Reads the lifetime download count of a single conda-forge package.
 *
 * @param {string} name - Package name on the conda-forge channel.
 * @returns {Promise<number>} The package's lifetime download count.
 */
export async function fetchCondaForgeDownloads(name) {
  const url = `https://api.anaconda.org/package/conda-forge/${encodeURIComponent(name)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`conda-forge ${name}: ${res.status}`);

  return readCondaForgeTotal(await res.json(), name);
}

/**
 * Combined download count of one project across every channel it ships
 * through. Cached per process, so the CV page and the LaTeX generators do not
 * re-fetch what the pre-build step already asked for.
 *
 * @param {string} repo - Repository name under {@link OWNER}.
 * @param {string} [token] - GitHub token; falls back to the environment.
 * @returns {Promise<{total:number, releases:number, excludedVerification:number, docker:number, nuget:number, conda:number, manual:number}>} Counts per channel.
 */
export function fetchProjectDownloads(repo, token) {
  const cached = cache.get(repo);
  if (cached) return cached;

  const config = DOWNLOAD_SOURCES[repo];
  if (!config)
    return Promise.resolve({
      total: 0,
      releases: 0,
      excludedVerification: 0,
      docker: 0,
      nuget: 0,
      conda: 0,
      manual: 0,
    });

  const promise = (async () => {
    const [release, dockerCounts, nugetCounts, condaCounts] = await Promise.all(
      [
        config.releases
          ? fetchReleaseDownloads(repo, token)
          : { artifacts: 0, verification: 0 },
        Promise.all((config.docker ?? []).map(fetchDockerHubPulls)),
        Promise.all((config.nuget ?? []).map(fetchNuGetDownloads)),
        Promise.all((config.conda ?? []).map(fetchCondaForgeDownloads)),
      ],
    );
    const docker = dockerCounts.reduce((sum, n) => sum + n, 0);
    const nuget = nugetCounts.reduce((sum, n) => sum + n, 0);
    const conda = condaCounts.reduce((sum, n) => sum + n, 0);
    const manual = config.manual?.count ?? 0;
    // `total` sums the five CHANNELS only. `excludedVerification` rides along
    // for auditability and is never a summand (see isVerificationAsset).
    return {
      total: release.artifacts + docker + nuget + conda + manual,
      releases: release.artifacts,
      excludedVerification: release.verification,
      docker,
      nuget,
      conda,
      manual,
    };
  })();

  // Don't cache a rejection: a later caller should be able to retry.
  promise.catch(() => cache.delete(repo));
  cache.set(repo, promise);
  return promise;
}

/**
 * Fetches every configured project at once and aggregates the grand total.
 *
 * @param {string} [token] - GitHub token; falls back to the environment.
 * @returns {Promise<{total:number, sources:{githubReleases:number, dockerHub:number, nuget:number, condaForge:number, manual:number}, excluded:{githubVerification:number}, manualVerifiedOn:string, projects:Record<string,{total:number, releases:number, excludedVerification:number, docker:number, nuget:number, conda:number, manual:number}>}>} The full breakdown.
 */
export async function fetchAllDownloads(token) {
  const repos = Object.keys(DOWNLOAD_SOURCES);
  const counts = await Promise.all(
    repos.map((repo) => fetchProjectDownloads(repo, token)),
  );

  /** @type {Record<string, {total:number, releases:number, excludedVerification:number, docker:number, nuget:number, conda:number, manual:number}>} */
  const projects = {};
  let githubReleases = 0;
  let githubVerification = 0;
  let dockerHub = 0;
  let nuget = 0;
  let condaForge = 0;
  let manual = 0;
  for (const [index, repo] of repos.entries()) {
    const count = counts[index];
    projects[repo] = count;
    githubReleases += count.releases;
    githubVerification += count.excludedVerification;
    dockerHub += count.docker;
    nuget += count.nuget;
    condaForge += count.conda;
    manual += count.manual;
  }

  // `sources` is a strict partition of `total`; anything NOT in the total goes
  // under `excluded`, so summing `sources` can never reproduce the inflated
  // figure this split exists to remove.
  return {
    total: githubReleases + dockerHub + nuget + condaForge + manual,
    sources: { githubReleases, dockerHub, nuget, condaForge, manual },
    excluded: { githubVerification },
    manualVerifiedOn: MANUAL_COUNTS_VERIFIED_ON,
    projects,
  };
}

/**
 * Compact rendering of a download count, matching the CV metric badges
 * (`~138k`). Exact below 1,000, which only happens for figures we do not
 * display anyway.
 *
 * @param {number} count - The download count.
 * @returns {string} The compact figure.
 */
export function compactDownloads(count) {
  return count >= 1000 ? `~${Math.round(count / 1000)}k` : String(count);
}
