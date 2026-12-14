/**
 * Sitemap lastmod dates, derived from content rather than from the build clock.
 *
 * The `@astrojs/sitemap` `serialize` callback only receives the page URL, with
 * no access to content-collection data, so everything it needs is resolved here
 * once and exposed as lookup maps.
 *
 * ── Why this covers more than posts now ──────────────────────────────────
 * This module used to answer for blog posts only, and every other URL fell back
 * to a single build timestamp. On this site `pnpm build` is the deploy, so that
 * meant 98 of 122 URLs advertised a brand-new `lastmod` on every deploy,
 * identical to the millisecond, including 18 tool pages that simultaneously
 * declared `changefreq: yearly`. Crawlers discount `lastmod` from sources that
 * behave that way, which devalued the signal on the 24 post URLs where it was
 * accurate.
 *
 * Each page now answers from whatever actually determines its content:
 * frontmatter dates where they exist, the git history of the source file
 * otherwise, and for index/tag/category pages the newest date among the items
 * they list: a listing really is modified when a new entry appears in it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import { load as parseYaml } from "js-yaml";

import { lastCommitDate, yamlRevisions } from "../utils/content-date.js";
import { faqBlockDates } from "../utils/faq-block-dates.js";
import { postDateModified } from "../utils/post-dates.js";
import { getSeries } from "../utils/series.js";

// Anchored to the process CWD rather than to `import.meta.url`: Astro bundles
// this module into an SSR chunk whose `import.meta.url` points at the build
// output, so the readdirSync fell into
// its own catch and returned an empty list, silently, which is why /blog/ and
// /tools/ came out with no `dateModified` while every other page worked.
const SRC_DIR = pathToFileURL(`${process.cwd()}/src/`);

/** Pages whose rendered lists come from the build-time contributions dataset. */
const DATA_DATED_PAGES = new Set(["/projects/", "/projects/contributions/"]);

/**
 * `displayChangedAt` of the build-time contributions dataset: when what the
 * pages show from it last changed (see `scripts/ghc/rebuild-state.mjs`).
 * Undefined when the file or the field is missing.
 *
 * @returns The ISO timestamp, if known.
 */
function datasetDisplayChangedAt(): string | undefined {
  try {
    const raw = readFileSync(
      fileURLToPath(new URL("data/ghc/projects-contributions.json", SRC_DIR)),
      "utf8",
    );
    const value = (JSON.parse(raw) as { displayChangedAt?: unknown })
      .displayChangedAt;
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}
const POSTS_DIR = new URL("content/posts/", SRC_DIR);
const LOCALE_DIRS = ["en", "es"];

interface PostFrontmatter {
  slug?: string;
  publishedDate?: string | Date;
  updatedDate?: string | Date;
  /** Re-verification date + pinned versions; a term of `dateModified`. */
  lastVerified?: { date?: string | Date; versions?: string[] };
  draft?: boolean;
}

/** Extracts and parses the YAML frontmatter block from raw MDX content. */
function parseFrontmatter(raw: string): PostFrontmatter | undefined {
  // Tolerate CRLF line endings and a leading BOM/whitespace.
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw.trimStart());
  if (!match) return undefined;
  try {
    return parseYaml(match[1]) as PostFrontmatter;
  } catch {
    return undefined;
  }
}

/** Lists the files in a locale's post directory (empty if it doesn't exist). */
function listPostFiles(locale: string): { dir: URL; files: string[] } {
  const dir = new URL(`${locale}/`, POSTS_DIR);
  try {
    return { dir, files: readdirSync(fileURLToPath(dir)) };
  } catch {
    return { dir, files: [] }; // Locale directory may not exist.
  }
}

/**
 * Extracts `{ slug, iso }` from a post file, or undefined when the file is not
 * a published post or has no usable date.
 *
 * The date is the SAME computed `dateModified` the page's JSON-LD and the
 * markdown twin publish, max(publishedDate, updatedDate, lastVerified.date,
 * last substantive commit), so `<lastmod>` cannot disagree with the graph.
 * It used to read `updatedDate ?? publishedDate`, which inherited every missed
 * manual bump: 205d494 edited 25 post files and moved 4 dates, so 21 URLs
 * advertised a `lastmod` older than their own content.
 */
function readPostDate(
  dir: URL,
  file: string,
  locale: string,
): { slug: string; iso: string } | undefined {
  if (!file.endsWith(".mdx") || file.startsWith("_")) return undefined;
  const raw = readFileSync(fileURLToPath(new URL(file, dir)), "utf8");
  const fm = parseFrontmatter(raw);
  if (!fm?.slug || fm.draft || !fm.publishedDate) return undefined;
  const iso = postDateModified(`${locale}/${file}`, {
    publishedDate: fm.publishedDate,
    updatedDate: fm.updatedDate,
    lastVerified: fm.lastVerified,
  });
  return iso ? { slug: fm.slug, iso } : undefined;
}

/**
 * Builds a `"<locale>/<slug>" → lastmod ISO string` map from all non-draft
 * posts.
 *
 * Keyed per locale, not per slug. It used to keep one date per slug (the
 * newest of the two translations), which was harmless only while both locales
 * shared the same hand-maintained frontmatter dates. Now that the date folds in
 * the file's own git history the translations really do differ (05af5217 fixed
 * two unprefixed tool links in the Spanish post 010 and nothing in the
 * English one), and a single shared entry would have published one date for
 * both URLs while each page's own JSON-LD published its own.
 */
export function getPostDateMap(): Map<string, string> {
  const map = new Map<string, string>();

  for (const locale of LOCALE_DIRS) {
    const { dir, files } = listPostFiles(locale);
    for (const file of files) {
      const entry = readPostDate(dir, file, locale);
      if (entry) map.set(`${locale}/${entry.slug}`, entry.iso);
    }
  }

  return map;
}

/**
 * Last SUBSTANTIVE commit date for a repo-relative path, as a full ISO
 * timestamp.
 *
 * Delegates to `lastCommitDate` so a tool or static page is dated by the same
 * rule as a post: a commit the `Content-Bump:` trailer, a cosmetic
 * conventional type or `MECHANICAL_COMMITS` marks as mechanical does not move
 * it. This used to be `git log -1` of its own, which is how #497's inert
 * reformat restamped 50 URLs as revised (GEO audit #8). The paths are
 * repo-root-relative; `lastCommitDate` resolves that root by checking for
 * `.git` rather than trusting `import.meta.url`, which Astro relocates when it
 * bundles BaseHead's copy of this module.
 *
 * Returns undefined when git cannot answer (untracked file, no history) so
 * callers can fall back deliberately instead of inheriting a wrong date.
 */
function gitDate(repoRelativePath: string): string | undefined {
  return lastCommitDate(repoRelativePath);
}

/**
 * When each page's own FAQ last changed, newest across the two locales,
 * keyed by locale-stripped path.
 *
 * The pairs of a dozen pages share one `page_faq/<locale>.yaml` per locale,
 * so no page can list that file among its sources: any edit would restamp
 * all of them. Each page is dated by its own block instead (see
 * `faq-block-dates.ts`), and the resolver folds that date into whatever
 * else the page is dated by.
 *
 * @returns path to ISO timestamp, for the pages some revision changed.
 */
function pageFaqDates(): Map<string, string> {
  const dates = new Map<string, string>();
  for (const locale of LOCALE_DIRS) {
    const revisions = yamlRevisions(`src/content/page_faq/${locale}.yaml`);
    for (const [path, iso] of faqBlockDates(revisions)) {
      dates.set(path, newest(dates.get(path), iso) ?? iso);
    }
  }
  return dates;
}

/**
 * Newest of a set of ISO strings, ignoring undefined entries.
 *
 * ISO-8601 timestamps sort correctly as plain strings, but the comparator is
 * explicit so the ordering does not silently depend on that property.
 */
function newest(...dates: (string | undefined)[]): string | undefined {
  return dates
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => a.localeCompare(b))
    .at(-1);
}

/**
 * A frontmatter date as an ISO timestamp, or undefined when absent or invalid.
 *
 * Validity is decided with `Number.isNaN(getTime())` rather than by calling
 * `toISOString()` and catching: that method throws a RangeError on an
 * unparseable date, and the original code tested validity only afterwards, so
 * a single malformed `updatedDate` in any tool's frontmatter would abort
 * `pnpm build` for the whole site instead of skipping one page.
 *
 * Extracted so `getToolDateMap` stays under the cognitive-complexity budget,
 * and so neither `NaN` nor `Number.NaN` has to appear as a literal: ESLint's
 * unicorn plugin requires the first spelling and SonarJS requires the second,
 * so the only way to satisfy both is not to write either.
 */
function frontmatterDate(value: string | Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

/**
 * Repo-relative paths of the app components a tool MDX imports.
 *
 * Derived from the import statements rather than from an `appComponent`
 * frontmatter field, which is what this used to read. That field was the only
 * remaining copy of a name the MDX already states, and since the per-tool CSS
 * split (2026-08-22) nothing rendered from it, so a rename or a typo would
 * still build, `gitDate()` would quietly find no file, and the tool's
 * `<lastmod>` would stop tracking its own component. The import cannot drift:
 * if it is wrong the page does not compile.
 *
 * All matches count, not just the first: `regex-tester` imports both
 * `RegexTester` and `RegexFlavorTable`, and an edit to either really does
 * change the page.
 */
function appComponentPaths(raw: string): string[] {
  const imports = raw.matchAll(
    /from\s+["']@components\/apps\/(\w+)\.astro["']/g,
  );
  return [...imports].map((match) => `src/components/apps/${match[1]}.astro`);
}

/**
 * Tool slug → lastmod, from frontmatter when present and git history otherwise.
 * Tool pages are hand-maintained MDX, so their real modification date is the
 * last time someone edited that MDX, never the deploy that happened to follow.
 */
function getToolDateMap(): Map<string, string> {
  const map = new Map<string, string>();
  const toolsDir = new URL("content/tools/", SRC_DIR);

  for (const locale of LOCALE_DIRS) {
    const dir = new URL(`${locale}/`, toolsDir);
    let files: string[];
    try {
      files = readdirSync(fileURLToPath(dir));
    } catch {
      continue; // Locale directory may not exist.
    }

    for (const file of files) {
      if (!file.endsWith(".mdx") || file.startsWith("_")) continue;
      const raw = readFileSync(fileURLToPath(new URL(file, dir)), "utf8");
      const fm = parseFrontmatter(raw);
      // A tool page is its interactive component far more than its MDX prose.
      // Keyed to frontmatter alone, all 46 tool URLs reported 2026-06-23 while
      // e.g. SubnetCalculator.astro had changed on 2026-08-01, understating
      // freshness and suppressing recrawl of genuinely changed pages. Take the
      // newest of: frontmatter, the MDX file, and the components it imports.
      const iso = newest(
        frontmatterDate(fm?.updatedDate ?? fm?.publishedDate),
        gitDate(`src/content/tools/${locale}/${file}`),
        ...appComponentPaths(raw).map((path) => gitDate(path)),
      );
      if (!iso) continue;
      const slug = fm?.slug ?? file.replace(/\.mdx$/, "");
      map.set(slug, newest(map.get(slug), iso) ?? iso);
    }
  }

  return map;
}

/**
 * Resolves `<lastmod>` for any sitemap URL from its real content source.
 *
 * @returns A function taking the locale-stripped path, plus the locale that was
 *   stripped off it, and returning an ISO timestamp, or undefined when nothing
 *   can be determined (the caller then omits `lastmod`: an absent element is
 *   valid and honest, whereas the build clock is a claim that the page changed
 *   when it did not). The locale is optional because a caller that has already
 *   thrown it away (BaseHead) still gets today's answer, the newest across
 *   translations, rather than a wrong one.
 */
export function createLastmodResolver(): (
  path: string,
  locale?: string,
) => string | undefined {
  const postDates = getPostDateMap();
  const toolDates = getToolDateMap();

  const newestPost = newest(...postDates.values());
  const newestTool = newest(...toolDates.values());

  // Static pages, each keyed to whatever file actually holds its content.
  const staticSources: Record<string, string[]> = {
    // The home's own content, folded with the newest post and tool below.
    // Dated by those two alone, the page kept 2026-09-22 after #527 replaced
    // its featured projects and added the contributions line (twin audit
    // 2026-09-27, W9). The featured list is `featured_projects` in site.yaml,
    // each card's copy comes from projects.yaml through featured-projects.ts,
    // the markdown twin is assembled from home-facts.ts, and the hero, bio
    // and every label are translation strings: same over-reporting tradeoff
    // as /about/ and /homelab/.
    "/": [
      "src/pages/index.astro",
      "src/pages/es/index.astro",
      "src/components/pages/HomePage.astro",
      "src/utils/featured-projects.ts",
      "src/utils/llms/home-facts.ts",
      "src/content/site_config/site.yaml",
      "src/content/profile/projects.yaml",
      "src/i18n/translations/en/common.ts",
      "src/i18n/translations/es/common.ts",
    ],
    // The YAML holds the structured facts; the editorial policy, the bio and
    // every heading are strings in the translation bundles. Keyed to the YAML
    // alone, the page rewrote its own correction policy (this change) without
    // its `lastmod` moving a day: the same failure this module fixes for
    // posts. Same reasoning, and same over-reporting tradeoff, as /privacy/
    // and /feeds/ below.
    "/about/": [
      "src/content/profile/about.yaml",
      "src/components/pages/AboutPage.astro",
      "src/i18n/translations/en/common.ts",
      "src/i18n/translations/es/common.ts",
    ],
    "/uses/": ["src/content/profile/uses.yaml"],
    // NEVER src/data/ghc/*.json: those are pre-build output, refreshed on
    // every build from a live query, and are .gitignore'd besides; keying
    // lastmod to them would restamp both pages on every deploy regardless of
    // whether anything editorial changed. contributions.yaml IS curation
    // content (the "why", the featured picks) and belongs here.
    "/projects/": [
      "src/content/profile/projects.yaml",
      "src/content/profile/contributions.yaml",
      "src/components/pages/ProjectsPage.astro",
      "src/components/projects",
    ],
    "/projects/contributions/": [
      "src/content/profile/contributions.yaml",
      // Committed, unlike the ghc dataset: a new Credly badge reaches git
      // through the commit deploy-live asks for.
      "src/data/credly-badges.json",
      "src/components/pages/ContributionsPage.astro",
      "src/components/projects",
      "src/pages/projects/contributions.astro",
      "src/pages/es/projects/contributions.astro",
      // Every heading, pill and duration word is a translation string: same
      // reasoning and over-reporting tradeoff as /about/ and /homelab/.
      "src/i18n/translations/en/common.ts",
      "src/i18n/translations/es/common.ts",
    ],
    "/cv/": ["src/content/cv/en.yaml", "src/content/cv/es.yaml"],
    "/publications/": [
      "src/content/publications_data/papers.bib",
      "src/content/publications_data/coauthors.yaml",
    ],
    // The page shell almost never changes; every rendered metric, service
    // card and island lives in src/components/homelab/. Keyed to the shell
    // alone, the sitemap claimed February for a page whose content changed in
    // July (de6d9f1, "Retire Meshtastic from the homelab"), the oldest and
    // least truthful lastmod in the file. gitDate() accepts a directory
    // pathspec, and newest() folds the two together. Every panel's prose and
    // label is a translation string, so the bundles count too, with the same
    // over-reporting tradeoff as /about/: without them, correcting which
    // bouncers receive CrowdSec's decisions left the date where it was.
    "/homelab/": [
      "src/pages/homelab.astro",
      "src/components/homelab",
      "src/components/pages/HomelabPage.astro",
      "src/i18n/translations/en/common.ts",
      "src/i18n/translations/es/common.ts",
    ],
    // The two document pages. Their copy is MDX under src/content/pages/, not
    // the translation bundles: the privacy entry still named those bundles long
    // after the move, so its <lastmod> tracked any unrelated UI string edit and
    // ignored edits to the policy itself. `/license/` was missing entirely,
    // which is why both of its locales shipped with no <lastmod> at all,
    // caught by the sitemap completeness test.
    "/privacy/": [
      "src/content/pages/en/privacy.mdx",
      "src/content/pages/es/privacy.mdx",
      "src/components/pages/DocumentPage.astro",
    ],
    "/license/": [
      "src/content/pages/en/license.mdx",
      "src/content/pages/es/license.mdx",
      "src/components/pages/DocumentPage.astro",
    ],
    // Same reasoning as /privacy/: the page copy lives in the translation
    // bundles; the component holds the structure.
    "/feeds/": [
      "src/components/pages/FeedsPage.astro",
      "src/i18n/translations/en/common.ts",
      "src/i18n/translations/es/common.ts",
    ],
  };
  const staticDates = new Map<string, string | undefined>(
    Object.entries(staticSources).map(([path, sources]) => [
      path,
      newest(...sources.map((source) => gitDate(source))),
    ]),
  );

  const faqDates = pageFaqDates();

  const resolve = (rawPath: string, locale?: string): string | undefined => {
    const path = rawPath === "" ? "/" : rawPath;

    // Home: the newest thing it surfaces or holds. It is a shop window onto
    // the posts and tools, so it changes when they do, and it also changes
    // when its own sources do (the entry in `staticSources` above).
    if (path === "/")
      return newest(staticDates.get(path), newestPost, newestTool);

    // `[^/]+` also matches the section roots `/blog/series/` and `/blog/tags/`,
    // which are not post slugs; without this guard they resolved to
    // `postDates.get("series")` (undefined) and returned early, so those two
    // URLs shipped with no <lastmod> at all and were resubmitted to IndexNow on
    // every single deploy as "unknown, assume changed".
    const postSlug = /^\/blog\/([^/]+)\/?$/.exec(path);
    if (postSlug && !["series", "tags"].includes(postSlug[1])) {
      // The map is keyed per locale because the two translations of a post
      // have their own edit histories. A caller that knows which one it is
      // asking about gets that page's own date; one that does not falls back
      // to the newest of the pair, which is what every caller used to get.
      const key = postSlug[1];
      return locale
        ? postDates.get(`${locale}/${key}`)
        : newest(...LOCALE_DIRS.map((l) => postDates.get(`${l}/${key}`)));
    }

    const toolSlug = /^\/tools\/([^/]+)\/?$/.exec(path);
    if (toolSlug && toolSlug[1] !== "categories")
      return toolDates.get(toolSlug[1]);

    // Listings are modified when their contents are. Tag and category pages
    // resolve to the newest item of their kind rather than the newest item
    // carrying that exact tag: the sitemap has no tag index to consult here,
    // and over-reporting within the same corpus is far cheaper than the build
    // clock this replaces.
    if (path === "/blog/" || path.startsWith("/blog/tags/")) return newestPost;
    const seriesSlug = /^\/blog\/series\/([^/]+)\/?$/.exec(path)?.[1];
    if (seriesSlug) return seriesHubDate(seriesSlug, postDates) ?? newestPost;
    if (path === "/blog/series/") return newestPost;
    if (path === "/tools/" || path.startsWith("/tools/categories/"))
      return newestTool;

    // /feeds/ lists the five newest posts, so a new or updated post changes
    // the page just as much as an edit to its own copy does. Same shop-window
    // reasoning as "/" above, folded with its static sources.
    if (path === "/feeds/") return newest(staticDates.get(path), newestPost);

    // The contributions lists are rendered from a dataset that is not in git
    // (see the note on `/projects/` above), so git alone never saw them
    // change: after a scheduled rebuild with new data, the page said
    // "Snapshot as of" today and "Updated" the day of its last commit (GEO
    // audit #10, M3). The dataset carries the moment its DISPLAYED part last
    // changed, which is what moves the date, and nothing else in it does.
    if (DATA_DATED_PAGES.has(path)) {
      return newest(staticDates.get(path), datasetDisplayChangedAt());
    }

    return staticDates.get(path);
  };

  // A page's FAQ is part of the page: the visible section, the FAQPage node
  // and the twin all carry it, so a revised answer revises the page.
  return (rawPath, locale) =>
    newest(
      resolve(rawPath, locale),
      faqDates.get(rawPath === "" ? "/" : rawPath),
    );
}

/**
 * The date of a series hub: the newest post of THAT series.
 *
 * A hub lists its own posts, so it is modified when one of them is, not when
 * any post is. Dated by the newest post of the whole blog, every edit to any
 * post restamped all the hubs and resubmitted them to IndexNow with an
 * unchanged body (GEO audit #9, LOW). The index of series still lists every
 * series, so the newest post remains the right date for it.
 *
 * @param slug - The series URL segment.
 * @param postDates - Post dates keyed `<locale>/<post slug>`.
 * @returns ISO timestamp, or undefined for an unknown series or one with no
 *   dated post.
 */
function seriesHubDate(
  slug: string,
  postDates: Map<string, string>,
): string | undefined {
  const series = getSeries(slug);
  if (!series) return undefined;
  const dates: (string | undefined)[] = [];
  for (const [key, iso] of postDates) {
    const postSlug = key.replace(/^[a-z]{2}\//, "");
    if (series.posts.some((prefix) => postSlug.startsWith(`${prefix}-`)))
      dates.push(iso);
  }
  return newest(...dates);
}

/** Lazily-built singleton behind {@link pageLastmod}. */
let lastmodResolver:
  ((path: string, locale?: string) => string | undefined) | undefined;

/**
 * Memoised view of {@link createLastmodResolver} for use from page components.
 *
 * The resolver shells out to `git log` several times while it builds its maps,
 * which is fine once during sitemap serialization but not once per page: the
 * schema builders run for all 126 pages, and rebuilding would spawn hundreds of
 * git processes. The singleton keeps it to one pass.
 *
 * Exists so `dateModified` in the JSON-LD comes from exactly the same source as
 * `<lastmod>` in the sitemap. Those 36 collection and WebPage nodes had no
 * `dateModified` at all even though the sitemap already knew the date
 * (GEO audit 2026-08-22, M8).
 *
 * @param path - Locale-stripped path, e.g. `/blog/` or `/cv/`.
 * @param locale - The locale that was stripped off it, when the caller still
 *   knows it. Only post URLs differ per locale; everything else ignores it.
 * @returns ISO timestamp, or undefined when the date cannot be determined.
 */
export function pageLastmod(path: string, locale?: string): string | undefined {
  lastmodResolver ??= createLastmodResolver();
  return lastmodResolver(path, locale);
}
