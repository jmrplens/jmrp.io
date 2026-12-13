/** Type declarations for download-sources.mjs. */

/** Download counts of one project, split by distribution channel. */
export interface ProjectDownloads {
  /** Every channel combined: the figure shown next to the project. */
  total: number;
  /** Cumulative GitHub release-asset downloads. */
  releases: number;
  /**
   * Cumulative downloads of verification assets (checksums, signatures,
   * SBOMs). Reported so the exclusion is auditable; NEVER a summand of
   * `total` (see `isVerificationAsset`).
   */
  excludedVerification: number;
  /** Cumulative Docker Hub pulls. */
  docker: number;
  /** Lifetime NuGet downloads, meta packages only. */
  nuget: number;
  /** Lifetime conda-forge downloads, every file of each package. */
  conda: number;
  /** Hand-read counts from channels that refuse scripted requests. */
  manual: number;
}

/** Per-project distribution channels, keyed by GitHub repository name. */
export const DOWNLOAD_SOURCES: Record<
  string,
  {
    releases: boolean;
    docker: string[];
    /** NuGet package ids; absent when the project ships through no such feed. */
    nuget?: string[];
    /** conda-forge package names; absent when the project is not on conda-forge. */
    conda?: string[];
    manual?: { source: string; count: number };
  }
>;

/** Date the hand-read `manual` counts were last verified (ISO date). */
export const MANUAL_COUNTS_VERIFIED_ON: string;

/** GitHub account that owns every configured project. */
export const OWNER: string;

/**
 * GitHub API request headers, with auth when a token is available.
 *
 * @param token - GitHub token; falls back to the environment.
 * @returns Request headers.
 */
export function ghHeaders(token?: string): Record<string, string>;

/** Minimum count before a project's own download figure is displayed. */
export const DOWNLOADS_DISPLAY_MIN: number;

/**
 * Sums `download_count` across every release asset of a repo, split by kind.
 *
 * @param repo - Repository name under the owner account.
 * @param token - GitHub token; falls back to the environment.
 * @returns Downloads of distributable assets, and of verification assets.
 */
export function fetchReleaseDownloads(
  repo: string,
  token?: string,
): Promise<{ artifacts: number; verification: number }>;

/**
 * Whether a release asset verifies a download instead of being one.
 *
 * @param name - The release asset filename.
 * @returns True when the asset verifies a download instead of being one.
 */
export function isVerificationAsset(name: string): boolean;

/**
 * Reads the cumulative `pull_count` of a single Docker Hub image.
 *
 * @param slug - `namespace/repository` slug.
 * @returns The image's pull count.
 */
export function fetchDockerHubPulls(slug: string): Promise<number>;

/**
 * Reads the lifetime download count of a single NuGet package.
 *
 * @param id - Package id, e.g. `gitlab-mcp-server`.
 * @returns The package's lifetime download count.
 */
export function fetchNuGetDownloads(id: string): Promise<number>;

/**
 * Reads the lifetime download count of one package out of a search response.
 *
 * @param body - Parsed search response.
 * @param id - Package id that was asked for.
 * @returns The package's lifetime download count.
 */
export function readNuGetTotal(body: unknown, id: string): number;

/**
 * Reads the lifetime download count of one conda-forge package out of the
 * package record anaconda.org serves.
 *
 * @param body - Parsed package record.
 * @param name - Package name that was asked for.
 * @returns The sum of `ndownloads` over every file of the package.
 */
export function readCondaForgeTotal(body: unknown, name: string): number;

/**
 * Reads the lifetime download count of a single conda-forge package.
 *
 * @param name - Package name on the conda-forge channel.
 * @returns The package's lifetime download count.
 */
export function fetchCondaForgeDownloads(name: string): Promise<number>;

/**
 * Combined download count of one project across every channel (cached).
 *
 * @param repo - Repository name under the owner account.
 * @param token - GitHub token; falls back to the environment.
 * @returns Counts per channel.
 */
export function fetchProjectDownloads(
  repo: string,
  token?: string,
): Promise<ProjectDownloads>;

/**
 * Fetches every configured project at once and aggregates the grand total.
 *
 * @param token - GitHub token; falls back to the environment.
 * @returns The full breakdown.
 */
export function fetchAllDownloads(token?: string): Promise<{
  total: number;
  /** A strict partition of `total`. */
  sources: {
    githubReleases: number;
    dockerHub: number;
    nuget: number;
    condaForge: number;
    manual: number;
  };
  /** Counted and reported, but deliberately outside `total`. */
  excluded: { githubVerification: number };
  manualVerifiedOn: string;
  projects: Record<string, ProjectDownloads>;
}>;

/**
 * Compact rendering of a download count (`~138k`).
 *
 * @param count - The download count.
 * @returns The compact figure.
 */
export function compactDownloads(count: number): string;
