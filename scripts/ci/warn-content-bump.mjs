/**
 * Warns when a pull request moves the date of pages it does not change.
 *
 * `/`, `/about/`, `/feeds/` and `/homelab/` take their text from
 * `src/i18n/translations/{en,es}/common.ts`, so a substantive commit to
 * those files dates all of them (CLAUDE.md, "Translation bundles
 * over-report"). A change that only touches the strings of the projects
 * pages moves none of their text: #763 announced eight URLs as revised that
 * way (GEO audit #15). The decision not to date by namespace stands, so this
 * is a reminder, not a gate: it always exits 0.
 *
 * It sees the projects namespaces only. An edit to the home page's own
 * strings (#761) also restamps the other three and is not reported.
 *
 * Usage, in CI on the merge commit of a pull request:
 *   PR_TITLE=... PR_BODY=... node scripts/ci/warn-content-bump.mjs HEAD^1
 *
 * @module
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isSubstantive } from "../../src/utils/post-dates.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const BUNDLES = ["en", "es"].map(
  (locale) => `src/i18n/translations/${locale}/common.ts`,
);

/** The projects pages' strings... */
const PROJECTS_KEY = /^pages\.projects[^.]*\./u;

/** ...less the two that /about/ and the home page's markdown twin print. */
const PRINTED_ELSEWHERE = new Set([
  "pages.projects.hosted",
  "pages.projects.language",
]);

/**
 * Flattens a translation tree into `a.b.c → text`.
 *
 * @param {object} tree - The bundle, or a branch of it.
 * @param {string} [prefix] - Key of the branch.
 * @returns {Map<string, unknown>} Every leaf by its full key.
 */
function leaves(tree, prefix = "") {
  return new Map(
    Object.entries(tree).flatMap(([key, value]) =>
      value !== null && typeof value === "object"
        ? [...leaves(value, `${prefix}${key}.`)]
        : [[`${prefix}${key}`, value]],
    ),
  );
}

/**
 * The keys whose text differs between two versions of a bundle, added and
 * removed ones included.
 *
 * @param {object} before - The bundle on the base branch.
 * @param {object} after - The bundle in the pull request.
 * @returns {string[]} Their full keys, sorted.
 */
export function changedKeys(before, after) {
  const old = leaves(before);
  const current = leaves(after);
  return [...new Set([...old.keys(), ...current.keys()])]
    .filter((key) => old.get(key) !== current.get(key))
    .toSorted((a, b) => a.localeCompare(b));
}

/**
 * Whether to remind the author of the marker.
 *
 * @param {object} change - The pull request.
 * @param {readonly string[]} change.keys - Keys changed in the bundles.
 * @param {string} change.title - Its title, which the squash subject becomes.
 * @param {string} change.body - Its description.
 * @returns {boolean} True when only projects keys changed and nothing says
 *   whether the dates should move.
 */
export function needsMarker({ keys, title, body }) {
  const onlyProjects = keys.every(
    (key) => PROJECTS_KEY.test(key) && !PRINTED_ELSEWHERE.has(key),
  );
  if (keys.length === 0 || !onlyProjects) return false;
  const marked = /^Content-Bump:\s*\S/imu.test(body);
  return !marked && isSubstantive("", title, "");
}

/**
 * Loads a bundle's `common` object from its source text.
 *
 * @param {string} source - The TypeScript source.
 * @param {string} file - Where to write it for Node to import.
 * @returns {Promise<object>} The bundle.
 */
async function loadBundle(source, file) {
  fs.writeFileSync(file, source);
  const { common } = await import(pathToFileURL(file).href);
  return common;
}

/**
 * Compares both bundles with the base commit and prints the warning.
 *
 * @param {string} base - Git revision to compare with.
 * @returns {Promise<void>}
 */
async function main(base) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "content-bump-"));
  try {
    const keys = [];
    for (const [index, bundle] of BUNDLES.entries()) {
      const before = execFileSync(
        "/usr/bin/git",
        ["show", `${base}:${bundle}`],
        {
          cwd: ROOT,
          encoding: "utf8",
        },
      );
      const after = fs.readFileSync(path.join(ROOT, bundle), "utf8");
      if (before === after) continue;
      keys.push(
        ...changedKeys(
          await loadBundle(before, path.join(scratch, `before-${index}.ts`)),
          await loadBundle(after, path.join(scratch, `after-${index}.ts`)),
        ),
      );
    }
    const { PR_TITLE: title = "", PR_BODY: body = "" } = process.env;
    if (needsMarker({ keys, title, body })) {
      console.log(
        "::warning title=Page dates::Every string changed in common.ts belongs to the projects pages, but this commit will also date /, /about/, /feeds/ and /homelab/ as revised, in both languages. If the pull request changes none of the site's dated pages, type a `Content-Bump: skip` trailer in the squash box: only the squash message reaches main, not a branch commit nor this description. The trailer holds back every page of the commit, so leave it out when one of them really changes.",
      );
    } else {
      console.log("Page dates: nothing to remind.");
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main(process.argv[2] ?? "HEAD^1");
  } catch (error) {
    // A reminder that cannot run must not turn the pull request red.
    const message = error instanceof Error ? error.message : String(error);
    console.log(`Page dates: could not compare the bundles. ${message}`);
  }
}
