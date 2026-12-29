/**
 * TypeScript shape of `src/data/ghc/projects-contributions.json`
 * (`scripts/ghc/build-data.mjs`'s output), used to cast the statically
 * imported JSON in `ProjectsPage.astro`, `ContributionsPage.astro` and
 * `projects-markdown.ts`.
 *
 * Why a cast instead of relying on `resolveJsonModule`'s inferred type:
 * TypeScript infers a JSON import's object-valued fields as their EXACT
 * literal shape from the file on disk: `ledgerByYear`'s keys become the
 * literal union of the year strings the current dataset happens to have
 * (`"2018" | "2021" | ...`), with no index signature, so indexing it with a
 * plain `string` (`ledgerByYear[year]`) is a type error. That shape is
 * correct for the exact file that produced it and wrong for the type this
 * data actually has: this is generated, refreshed content, whose keys are
 * only known at runtime. Casting once, here, to a real `Record<string, …>`
 * shape is the honest fix: narrowing every call site's `year`/`project`
 * variable individually would fight the inferred type forever.
 *
 * @module
 */

/** Where a contribution lives. Absent in datasets older than GitLab support. */
export type ContributionPlatform = "github" | "gitlab";

/** One curated highlight (`contributions.yaml`'s `featured`). */
export interface HighlightItem {
  /** Repository full name (`owner/repo`, or the GitLab project path). */
  readonly repo: string;
  /** PR/issue number, or the GitLab merge request IID. */
  readonly number: number;
  /** Whether it is a pull/merge request or an issue. */
  readonly kind: "pull_request" | "issue";
  /** Where it lives; absent means GitHub. */
  readonly platform?: ContributionPlatform;
  /** One factual line on why it matters, per locale. */
  readonly why: { readonly en: string; readonly es: string };
  /** True when title and link must not be shown. */
  readonly redacted: boolean;
  /** Every PR/MR number the highlight stands for; absent means `[number]`. */
  readonly numbers?: readonly number[];
  /** Summed diff size of those PRs/MRs, or `null`/absent when unknown. */
  readonly size?: DiffSize | null;
  /** Main language of the project, or `null`/absent when unknown or hidden. */
  readonly language?: string | null;
  /** The area of the work, per locale; absent or `null` when not declared. */
  readonly domain?: { readonly en: string; readonly es: string } | null;
  /** What was done, the card's title, per locale; absent or `null` when not declared. */
  readonly headline?: { readonly en: string; readonly es: string } | null;
  /** Technical terms shown on the lead cards. */
  readonly tags?: readonly string[];
  /** How many of `numbers` the ledger holds as merged. */
  readonly merged?: number;
  /** ISO time of the first merge, or `null` when none merged. */
  readonly mergedFrom?: string | null;
  /** ISO time of the last merge, or `null` when none merged. */
  readonly mergedTo?: string | null;
  /** The reference chips, each with its title when it may be shown. */
  readonly refs?: readonly HighlightRef[];
}

/** One reference chip of a highlight. */
export interface HighlightRef {
  /** PR number or merge request IID. */
  readonly number: number;
  /** Its title, or `null` when redacted or unknown. */
  readonly title: string | null;
}

/** Summed diff size of one or more pull/merge requests. */
export interface DiffSize {
  /** How many PRs/MRs the sum covers. */
  readonly prs: number;
  /** Lines added, or `null` when some covered item has no line count. */
  readonly additions: number | null;
  /** Lines removed, or `null` when some covered item has no line count. */
  readonly deletions: number | null;
  /** Files touched, summed per item. */
  readonly changedFiles: number;
}

/** One row of the "Contributed to" strip. */
export interface ContributedToItem {
  /** Folded display name of the upstream project. */
  readonly project: string;
  /** The repository used for the star count and the link. */
  readonly repo: string;
  /** Where it lives; absent means GitHub. */
  readonly platform?: ContributionPlatform;
  /** Merged code/docs pull or merge requests into it. */
  readonly merged: number;
  /** ISO date of the latest merge, if any. */
  readonly lastMergedAt: string | null;
  /** Star count, or `null` when it could not be fetched. */
  readonly stars: number | null;
  /** Main language (detected, or the YAML override); `null`/absent = none. */
  readonly language?: string | null;
}

/** One accepted GitHub Discussions answer. */
export interface AcceptedAnswerItem {
  /** Repository the discussion belongs to. */
  readonly fullName: string;
  /** Discussion number. */
  readonly number: number;
  /** Discussion title (upstream text, untranslated). */
  readonly title: string;
  /** Permalink to the accepted answer comment. */
  readonly answerUrl: string;
  /** ISO date the answer was posted. */
  readonly answeredAt: string;
}

/** A published security advisory the owner reported upstream. */
export interface PublishedAdvisoryItem {
  /** GHSA id, e.g. `GHSA-67rw-6x6r-23jr`. */
  readonly ghsa: string;
  /** Repository the advisory belongs to. */
  readonly fullName: string;
  /** The advisory's public title (upstream text, untranslated). */
  readonly summary: string;
  /** The advisory page on GitHub. */
  readonly url: string;
  /** `low`, `medium`, `high` or `critical`. */
  readonly severity: string;
  /** CVSS base score, when the advisory has one. */
  readonly cvss: number | null;
  /** CWE ids, e.g. `["CWE-22"]`. */
  readonly cwes: readonly string[];
  /** The owner's credit type (`reporter`, `finder`, ...). */
  readonly credit: string;
  /** ISO date the advisory was published. */
  readonly publishedAt: string;
}

/** One PR or issue in the full external-contributions ledger. */
export interface LedgerItem {
  /** Where it lives; absent means GitHub. */
  readonly platform?: ContributionPlatform;
  /** Whether it is a pull/merge request or an issue. */
  readonly kind: "pull_request" | "issue";
  /** Current state; `closed` means closed without merging. */
  readonly state: "merged" | "open" | "closed";
  /** Repository full name or GitLab project path. */
  readonly fullName: string;
  /** PR/issue number, or the GitLab merge request IID. */
  readonly number: number;
  /** ISO date it was opened. */
  readonly createdAt: string;
  /** Hours from open to merge, for merged items only. */
  readonly hoursToMerge: number | null;
  /**
   * The commit of a pull request the project landed itself and then closed,
   * which counts as merged (`scripts/ghc/landed-prs.mjs`). GitHub only.
   */
  readonly landedCommit?: string | null;
  /** Comment count at collection time. */
  readonly comments: number;
  /** Upstream title, or `null` when redacted. */
  readonly title: string | null;
  /** True when title and link must not be shown. */
  readonly redacted: boolean;
  /** Lines added; pull/merge requests only, absent in older datasets. */
  readonly additions?: number | null;
  /** Lines removed; pull/merge requests only, absent in older datasets. */
  readonly deletions?: number | null;
  /** Files touched; pull/merge requests only, absent in older datasets. */
  readonly changedFiles?: number | null;
}

/** Ledger, grouped by creation year then by folded project name. */
export type LedgerByYear = Record<string, Record<string, LedgerItem[]>>;

/** One shown GitHub achievement (`shapeAchievements()`'s output). */
export interface AchievementItem {
  /** Which platform awarded it; absent means GitHub. */
  readonly platform?: ContributionPlatform;
  /** Stable slug, e.g. `pull-shark`. */
  readonly achievement: string;
  /** Display name as the platform shows it. */
  readonly name: string;
  /** Tier multiplier GitHub shows (x2, x3, x4); 1 for the base tier. */
  readonly tierNumber: number;
  /** Tier colour, which also names the badge image. */
  readonly tierName: "gold" | "silver" | "bronze" | "default";
  /** Progress count when known and safe to show, else `null`. */
  readonly count: number | null;
  /** Count needed for the next tier; 0 at the top tier. */
  readonly nextThreshold: number;
  /** Progress towards the next tier, 0 to 100. */
  readonly percent: number;
  /** True when the estimated tier matches the one GitHub shows. */
  readonly agrees: boolean;
  /** GitLab only: when GitLab awarded it (the latest award when repeated). */
  readonly awardedAt?: string | null;
  /** GitLab only: how many times GitLab awarded it (absent means once). */
  readonly timesAwarded?: number;
  /** GitLab only: GitLab's own description of the achievement. */
  readonly description?: string | null;
}

/** The raw GitLab.com part (`scripts/gl/collect.mjs`), kept for fallback. */
export interface GitlabPart {
  /** ISO time of the last successful GitLab fetch. */
  readonly fetchedAt: string | null;
  /** GitLab username the data belongs to. */
  readonly username: string | null;
  /** Normalized merge requests and issues. */
  readonly items: readonly LedgerItem[];
  /** Upstream projects referenced by the items, with star counts. */
  readonly projects: readonly {
    readonly fullName: string;
    readonly name: string;
    readonly stars: number | null;
    readonly webUrl: string;
    readonly language?: string | null;
  }[];
}

/** One repo's community-issue-contributor count. */
export interface CommunityIssueRow {
  /** Own repository name. */
  readonly repo: string;
  /** Issues opened by other people. */
  readonly issues: number;
  /** Distinct people who opened them. */
  readonly people: number;
}

/** One repo's community-PR-contributor count. */
export interface CommunityPrRow {
  /** Own repository name. */
  readonly repo: string;
  /** Pull requests opened by other people. */
  readonly prs: number;
  /** Distinct people who opened them. */
  readonly people: number;
}

/** One upstream repo's landed-commit summary. */
export interface UpstreamLandedCommitsRow {
  /** Upstream repository. */
  readonly fullName: string;
  /** Commits by the owner that landed in it. */
  readonly commits: number;
  /** Distinct days with a landed commit. */
  readonly days: number;
  /** ISO date of the first landed commit. */
  readonly firstLandedAt: string;
  /** ISO date of the latest landed commit. */
  readonly lastLandedAt: string;
}

/** One maintained repo's engineering row ("How I maintain the projects"). */
export interface MaintenanceItem {
  /** Own repository name. */
  readonly repo: string;
  /** Days with contributions in the last 12 months. */
  readonly activeDays12m: number;
  /** ISO date of the owner's latest commit. */
  readonly lastOwnerCommitAt: string | null;
  /** CI matrix of the main workflow: job count and runner OSes. */
  readonly ci: {
    readonly repo: string;
    readonly jobs: number;
    readonly os: readonly string[];
  };
  /** Main-branch pass rate over 90 days, or `null`. */
  readonly ciPassRate90d: {
    readonly repo: string;
    readonly ok: number;
    readonly ko: number;
    readonly pct: number;
  } | null;
  /** CodeQL languages and last scan, or `null` when not set up. */
  readonly codeQl: {
    readonly repo: string;
    readonly languages: readonly string[];
    readonly lastScanAt: string;
  } | null;
  /** Repository policy flags (security policy, protection, updates). */
  readonly hygiene: Record<string, unknown> | null;
  /** Latest docs site deploy, or `null` when there is none. */
  readonly docsPublished: {
    readonly fullName: string;
    readonly lastPublishAt: string;
    readonly deploysIn90d: number;
  } | null;
}

/** The full generated dataset. */
export interface ContributionsDataset {
  /**
   * Repositories the subpage's listed rows live in (both platforms, after
   * `exclude`); absent in datasets older than GEO audit #10.
   */
  readonly listedRepos?: number;
  /**
   * Where the data came from: "live", "fixture" (the committed fixture,
   * copied whole) or "gitlab-fixture" (live InfluxDB data with the fixture's
   * GitLab.com part); absent in datasets written before GEO audit #11.
   */
  readonly source?: "live" | "fixture" | "gitlab-fixture";
  /** Bumped when the shape changes incompatibly. */
  readonly schemaVersion: number;
  /** ISO time this dataset was written. */
  readonly generatedAt: string;
  /** Freshness of the underlying ghchronicle data. */
  readonly asOf: string;
  /** Totals shown in the tiles and sentences. */
  readonly summary: {
    readonly contributionTotals: {
      readonly prMerged: number;
      readonly prOpen: number;
      readonly prClosed: number;
      readonly issuesOpen: number;
      readonly issuesClosed: number;
      readonly repos: number;
      readonly owners: number;
      readonly reposWithMerge: number;
      readonly lastPrDate: string | null;
    };
    readonly codeVsListingSplit: {
      readonly codeOrDocs: {
        readonly merged: number;
        readonly open: number;
        readonly closed: number;
        readonly reposMerged: number;
        readonly medianHoursToMerge: number | null;
      };
      readonly listing: {
        readonly merged: number;
        readonly open: number;
        readonly closed: number;
        readonly reposMerged: number;
        readonly medianHoursToMerge: number | null;
      };
    };
    readonly answersCount: number;
    readonly discussionTotals: {
      readonly comments: number;
      readonly discussions: number;
      readonly repos: number;
    };
    /** PR/MR and issue counts per platform (the totals above are sums). */
    readonly byPlatform?: Readonly<
      Record<
        ContributionPlatform,
        { readonly prs: number; readonly issues: number }
      >
    >;
  };
  /** Curated highlights, in display order. */
  readonly highlights: readonly HighlightItem[];
  /** The second tier under the highlights; absent in older datasets. */
  readonly alsoNotable?: readonly HighlightItem[];
  /** Upstream projects with merged work, most-starred first. */
  readonly contributedTo: readonly ContributedToItem[];
  /** Accepted GitHub Discussions answers. */
  readonly acceptedAnswers: readonly AcceptedAnswerItem[];
  /**
   * Security advisories reported in other people's repositories: the
   * published ones, newest first, and how many are still pending
   * publication (only a count: their text is never collected). Absent in
   * datasets written before it existed.
   */
  readonly securityAdvisories?: {
    readonly published: readonly PublishedAdvisoryItem[];
    readonly pending: number;
  };
  /** Code and docs pull/merge requests by year, then project. */
  readonly ledgerByYear: LedgerByYear;
  /** Issues opened in other people's repositories, by folded project. */
  readonly issuesByProject: Readonly<
    Record<string, { readonly open: number; readonly closed: number }>
  >;
  /** Listing/packaging PRs, by own roster project, then by listing target. */
  readonly listingsByOwnProject: Readonly<
    Record<
      string,
      Readonly<
        Record<
          string,
          {
            readonly fullName: string;
            readonly merged: number;
            readonly open: number;
          }
        >
      >
    >
  >;
  /** Achievements to show, already filtered and shaped. */
  readonly achievements: readonly AchievementItem[];
  /** Issues and PRs other people opened in the owner's repos. */
  readonly communityContributors: {
    readonly issues: readonly CommunityIssueRow[];
    readonly prs: readonly CommunityPrRow[];
  };
  /** Commits the owner landed upstream, per repository. */
  readonly upstreamLandedCommits: readonly UpstreamLandedCommitsRow[];
  /** Dependabot alerts fixed in the maintained repositories. */
  readonly dependabot: {
    readonly perRepo: readonly {
      readonly repo: string;
      readonly fixed: number;
      readonly medianDays: number | null;
    }[];
    readonly total: number;
    readonly medianDays: number | null;
    readonly within7Days: number;
  };
  /** One engineering row per maintained repository. */
  readonly maintenance: readonly MaintenanceItem[];
  /**
   * Build-time view of each active card's live rows (stars, 30-day gain,
   * latest stable release), keyed by repo. Only the markdown twin reads it,
   * to print the rows the card will show; absent in datasets written before
   * it existed.
   */
  readonly cardFacts?: Readonly<
    Record<
      string,
      {
        readonly stars: number;
        readonly stars30d: number;
        readonly releaseTag: string | null;
      }
    >
  >;
  /** Raw GitLab part, kept so a failed fetch can reuse it. */
  readonly gitlab?: GitlabPart;
}

/**
 * Casts the statically-imported JSON to {@link ContributionsDataset}. Routed
 * through `unknown` deliberately: see the module doc comment.
 *
 * @param data - The raw JSON import.
 * @returns The same object, typed.
 */
export function asContributionsDataset(data: unknown): ContributionsDataset {
  return data as ContributionsDataset;
}
