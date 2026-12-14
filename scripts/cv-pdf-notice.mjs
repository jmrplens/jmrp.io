/**
 * Finds the files a deploy left uncommitted, for the notice
 * `scripts/deploy-live.mjs` prints at the end of a production deploy.
 *
 * `build:cv` recompiles the six PDFs under `public/pdf/` whenever a figure
 * they embed changes (the downloads snapshot is part of its hash), so after
 * most deploys the served PDFs differ from the committed ones and `main`
 * lags production by a deploy. The PDFs stay in git (author decision,
 * 2026-09-30), so the deploy says so, with the commands that commit them,
 * instead of leaving it to be spotted in `git status` (GEO audit #11).
 *
 * Achievement badges are the second group (GEO audit #12, L4): a live GitLab
 * collection downloads `src/assets/achievements/<id>.png` at build time
 * (`scripts/ghc/fetch-achievement-badges.mjs`), and CI, which only has the
 * fixture, cannot, so a badge that is not committed breaks the next CI build.
 *
 * The Credly snapshot is the third (`scripts/credly/badges.mjs`): when a
 * build finds a new badge it rewrites `src/data/credly-badges.json` and
 * regenerates `public/identity/person.jsonld` from it, and the nine sites
 * that read the `#person` from GitHub only get the badge once both are
 * committed. A new badge changes what /projects/contributions/ shows, so this
 * group asks for a `content` commit, which moves that page's date; the other
 * two groups alone keep `chore`.
 *
 * The git calls are injected, so the parsing and the notice are tested
 * without a repository.
 *
 * Deliberately NOT in `scripts/cv/`: `build-cvs.mjs` hashes every `.mjs`
 * there as a PDF input, so an edit to this deploy-time helper (or to its
 * test) would force the ~70 s LaTeX recompile and rewrite the very PDFs it
 * reports on.
 *
 * @module
 */

/** Where the PDFs live, relative to the repository root. */
export const PDF_DIR = "public/pdf";

/** Where the achievement badges live, relative to the repository root. */
export const BADGES_DIR = "src/assets/achievements";

/** The Credly snapshot and the identity file regenerated from it. */
export const CREDLY_FILES = Object.freeze([
  "src/data/credly-badges.json",
  "public/identity/person.jsonld",
]);

/** A CV PDF directly under {@link PDF_DIR}. */
const CV_PDF_RE = /^public\/pdf\/CV_[^/]+\.pdf$/;

/** A badge image directly under {@link BADGES_DIR}. */
const BADGE_RE = /^src\/assets\/achievements\/[^/]+\.png$/;

/**
 * `git status` arguments: NUL-separated porcelain (no path quoting), every
 * untracked file listed on its own, and only {@link PDF_DIR} and
 * {@link BADGES_DIR}.
 */
export const GIT_STATUS_ARGS = Object.freeze([
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
  "--",
  PDF_DIR,
  BADGES_DIR,
  ...CREDLY_FILES,
]);

/**
 * @typedef {object} PorcelainEntry
 * @property {string} xy The two status letters (`??` for untracked).
 * @property {string} path Path relative to the repository root (the new
 *   path of a rename or copy).
 */

/**
 * @typedef {object} DeployChange
 * @property {string} path Path relative to the repository root.
 * @property {"pdf" | "badge" | "credly"} kind Which group the file belongs to.
 * @property {"untracked" | "deleted" | "renamed" | "added" | "modified"} state
 *   What git sees, in words.
 */

/**
 * @callback GitRunner
 * @param {readonly string[]} args - Arguments for `git`, run in the repository.
 * @returns {{status: number | null, stdout?: string | null, error?: Error}}
 *   The result, shaped like `spawnSync`'s with `encoding: "utf8"`.
 */

/**
 * Parses `git status --porcelain=v1 -z`. In that format a rename or copy is
 * followed by its original path as a field of its own, which is skipped.
 * Pure.
 *
 * @param {string} text - Raw output.
 * @returns {PorcelainEntry[]} One entry per changed path.
 */
export function parsePorcelainZ(text) {
  const fields = text.split("\0");
  /** @type {PorcelainEntry[]} */
  const entries = [];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    // "XY path" is at least four characters; the last field is empty.
    if (field.length < 4) continue;
    const xy = field.slice(0, 2);
    entries.push({ xy, path: field.slice(3) });
    if (/[RC]/.test(xy)) index += 1;
  }
  return entries;
}

/**
 * Names a porcelain status in words. Pure.
 *
 * @param {string} xy - The two status letters.
 * @returns {DeployChange["state"]} The state.
 */
function describeStatus(xy) {
  if (xy === "??") return "untracked";
  if (xy.includes("D")) return "deleted";
  if (xy.includes("R")) return "renamed";
  if (xy.startsWith("A")) return "added";
  return "modified";
}

/**
 * The CV PDFs and achievement badges in a `git status --porcelain=v1 -z`
 * output, in git's order. Pure.
 *
 * @param {string} text - Raw output.
 * @returns {DeployChange[]} Changed or untracked files of either group.
 */
export function findUncommittedDeployFiles(text) {
  /** @type {DeployChange[]} */
  const found = [];
  for (const entry of parsePorcelainZ(text)) {
    /** @type {DeployChange["kind"] | null} */
    let kind = null;
    if (CV_PDF_RE.test(entry.path)) kind = "pdf";
    else if (BADGE_RE.test(entry.path)) kind = "badge";
    else if (CREDLY_FILES.includes(entry.path)) kind = "credly";
    if (kind) {
      found.push({ path: entry.path, kind, state: describeStatus(entry.xy) });
    }
  }
  return found;
}

/**
 * Asks git which CV PDFs and achievement badges are uncommitted.
 *
 * @param {GitRunner} git - Runs git in the repository root.
 * @returns {DeployChange[] | null} The files, or null outside a git work tree
 *   (a deploy from an exported tree has nothing to commit).
 * @throws {Error} When git answers inside a work tree but `status` fails.
 */
export function detectUncommittedDeployFiles(git) {
  const inside = git(["rev-parse", "--is-inside-work-tree"]);
  if (inside.error || inside.status !== 0 || inside.stdout?.trim() !== "true") {
    return null;
  }
  const status = git(GIT_STATUS_ARGS);
  if (status.error || status.status !== 0) {
    const reason = status.error?.message ?? `exit code ${status.status}`;
    throw new Error(`git status failed (${reason})`);
  }
  return findUncommittedDeployFiles(status.stdout ?? "");
}

/**
 * Quotes a word for a POSIX shell, leaving plain paths as they are.
 *
 * @param {string} word - A path or argument.
 * @returns {string} The word, single-quoted when it needs to be.
 */
function shellQuote(word) {
  if (/^[\w./-]+$/.test(word)) return word;
  // Each `'` closes the quote, writes an escaped `'`, and reopens it.
  const escaped = word.replaceAll("'", String.raw`'\''`);
  return `'${escaped}'`;
}

/**
 * Joins phrases as English prose: "a", "a and b", "a, b and c". Pure.
 *
 * @param {readonly string[]} words - The phrases.
 * @returns {string} The list.
 */
function joinWords(words) {
  return words.length < 3
    ? words.join(" and ")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * The notice for uncommitted deploy files, one line per entry, with the exact
 * commands that commit them: one commit covering both groups. A `chore`
 * commit, because a CLAUDE.md rule keeps that type from moving any page's
 * date. Pure.
 *
 * @param {readonly DeployChange[]} files - Non-empty list from
 *   {@link findUncommittedDeployFiles}.
 * @param {object} options - Options.
 * @param {string} options.root - Repository root, for `git -C`.
 * @param {Date} options.date - Deploy time; its UTC day names the commit.
 * @returns {string[]} Lines, without a log prefix.
 */
export function formatDeployNotice(files, { root, date }) {
  const paths = files.map((file) => shellQuote(file.path)).join(" ");
  const width = Math.max(...files.map((file) => file.state.length));
  const day = date.toISOString().slice(0, 10);
  const repo = shellQuote(root);
  const pdfs = files.filter((file) => file.kind === "pdf").length;
  const badges = files.filter((file) => file.kind === "badge").length;
  const credly = files.filter((file) => file.kind === "credly").length;
  const groups = [
    pdfs > 0 ? `${pdfs} CV PDF(s) under ${PDF_DIR}/` : "",
    badges > 0 ? `${badges} achievement badge(s) under ${BADGES_DIR}/` : "",
    credly > 0 ? `${credly} Credly snapshot file(s)` : "",
  ].filter(Boolean);
  const subject = joinWords(
    [
      credly > 0 ? "the Credly badges" : "",
      pdfs > 0 ? "the CV PDFs" : "",
      badges > 0 ? "achievement badges" : "",
    ].filter(Boolean),
  );
  const type = credly > 0 ? "content" : "chore";
  const message = `${type}: refresh ${subject} from the ${day} deploy`;
  return [
    `⚠ NOTICE: ${joinWords(groups)} are not committed: this deploy produced them (build:cv, the live GitLab badge download, or a new Credly badge), so the live site serves files that git does not have yet.`,
    ...files.map((file) => `    ${file.state.padEnd(width)}  ${file.path}`),
    credly > 0
      ? "  Commit them so git matches production (a content commit: a new Credly badge moves the date of /projects/contributions/, and the #person reaches the other sites once it is merged):"
      : "  Commit them so git matches production (a chore commit moves no page date):",
    `    git -C ${repo} add -- ${paths}`,
    `    git -C ${repo} commit -m "${message}" -- ${paths}`,
    "  then push the branch and merge it through a PR as usual. Not fatal: the deploy itself is complete.",
  ];
}
