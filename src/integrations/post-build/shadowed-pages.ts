/**
 * Finds the built files a redirect map would hide.
 *
 * Nginx answers a redirect before it looks at the files, so a source that also
 * exists in the build is a page nobody can open. It happened to
 * `/blog/tags/performance/`: the tag was retired in August 2026, a later post
 * used it again, and the page was built, linked from its post and redirected
 * to the Nginx tag, which does not list that post (GEO audit #15).
 *
 * This module has no relative imports, on purpose: `node --test` runs it
 * through Node's own type stripping (`scripts/ci/shadowed-pages.test.mjs`),
 * which does not resolve `./utils.js` to `./utils.ts`.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

/**
 * The redirect sources that are also a file of the build. A source ending in
 * a slash is a page, so its `index.html` is looked up; any other source is
 * looked up as a file, which is how the card images are covered.
 *
 * Tag directories are lowercase and Nginx compares map keys without regard to
 * case, so the lookup lowercases the source.
 *
 * @param distDir - Build output directory.
 * @param sources - The paths the map redirects.
 * @returns The sources that exist in the build, in the order given.
 */
export function findShadowedPages(
  distDir: string,
  sources: readonly string[],
): string[] {
  return sources.filter((source) => {
    const file = source.endsWith("/") ? `${source}index.html` : source;
    const stats = fs.statSync(path.join(distDir, file.toLowerCase()), {
      throwIfNoEntry: false,
    });
    return stats?.isFile() ?? false;
  });
}
