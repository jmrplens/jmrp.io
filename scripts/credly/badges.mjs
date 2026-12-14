/**
 * Credly badges: the committed snapshot `src/data/credly-badges.json`, its
 * refresh from Credly's public API at build time, and the check the
 * scheduled rebuild runs.
 *
 * Where the badges come from: Credly serves every public badge of a profile
 * as JSON at `https://www.credly.com/users/<username>/badges.json`, with no
 * account or key (checked 2026-12-14). Only accepted, public badges that have
 * not expired are kept, and only the fields the site prints.
 *
 * Why a committed snapshot instead of the gitignored contributions dataset:
 * the same list feeds the `#person`'s `hasCredential`
 * (`scripts/utils/person-schema.mjs`), and `public/identity/person.jsonld` is
 * a committed file that nine other sites read from GitHub. So the shelf of
 * /projects/contributions/, BaseHead's `#person` and the canonical file all
 * read this one snapshot, and CI renders exactly what git holds.
 *
 * What a production build does ({@link refreshCredlySnapshot}, from the
 * pre-build integration): it asks Credly, rewrites the snapshot when the
 * list changed, regenerates `public/identity/person.jsonld` from it, and
 * self-hosts each badge's artwork under `src/assets/achievements/`. The new
 * badge is on the live site from that deploy; `deploy-live.mjs` then lists
 * the snapshot, the identity file and the artwork as uncommitted
 * (`scripts/cv-pdf-notice.mjs`), with the commands that commit them, so the
 * other sites get it once that commit is merged. A Credly that cannot be
 * reached only warns: the committed snapshot stays.
 *
 * The daily contributions rebuild also asks Credly ({@link credlyBadgesChanged}),
 * so a badge earned between deploys is on the site the next morning.
 *
 * @module
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { load as loadYaml } from "js-yaml";

import { ensureCredlyBadgeImages } from "../ghc/fetch-achievement-badges.mjs";

/** The snapshot, relative to the repository root. */
export const CREDLY_SNAPSHOT_PATH = "src/data/credly-badges.json";

/** Where the Credly username lives, relative to the repository root. */
const SOCIALS_PATH = "src/content/site_config/socials.yaml";

/** Per-request timeout. */
const TIMEOUT_MS = 15_000;

/** Pages read at most (Credly serves 48 badges a page). */
const MAX_PAGES = 10;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const USERNAME_RE = /^[\w.-]{1,100}$/;
const SLUG_RE = /^[a-z0-9-]{1,100}$/;
const ISSUER_URL_RE = /^https:\/\/www\.credly\.com\/org\/[\w-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {object} CredlyBadge
 * @property {string} id - Credly's badge id (a UUID).
 * @property {string} slug - The badge template's slug, which names the artwork file.
 * @property {string} name - The badge's name, as the issuer wrote it.
 * @property {{name: string, url: string | null}} issuer - The issuing organization
 *   and its page on Credly.
 * @property {string} issuedOn - Issue date, `YYYY-MM-DD`.
 * @property {string} url - The public verification page.
 * @property {string | null} image - The artwork on images.credly.com.
 */

/**
 * @typedef {object} CredlySnapshot
 * @property {string} username - The Credly profile's username.
 * @property {string} profileUrl - The profile page.
 * @property {CredlyBadge[]} badges - Oldest first.
 */

/**
 * The profile page of a Credly username.
 *
 * @param {string} username - Credly username.
 * @returns {string} The URL.
 */
export function credlyProfileUrl(username) {
  return `https://www.credly.com/users/${encodeURIComponent(username)}`;
}

/**
 * The issuing organization of one badge record: the entity Credly marks as
 * primary, else the first one.
 *
 * @param {any} record - A badge record from the API.
 * @returns {{name: string, url: string | null} | null} The issuer, or null.
 */
function issuerOf(record) {
  const entities = Array.isArray(record?.issuer?.entities)
    ? record.issuer.entities
    : [];
  const entity = (entities.find((e) => e?.primary) ?? entities[0])?.entity;
  if (typeof entity?.name !== "string" || entity.name.trim() === "") {
    return null;
  }
  const url =
    typeof entity.vanity_url === "string" &&
    ISSUER_URL_RE.test(entity.vanity_url)
      ? entity.vanity_url
      : null;
  return { name: entity.name.trim(), url };
}

/**
 * Turns one page of Credly's badge records into snapshot rows: accepted,
 * public, unexpired badges only, each held to the shape the site needs (a
 * record that does not fit is dropped). Pure.
 *
 * @param {readonly any[]} records - The `data` array of a badges.json page.
 * @param {Date} today - Reference day for expiry.
 * @returns {CredlyBadge[]} The badges, in no particular order.
 */
export function shapeCredlyBadges(records, today) {
  const day = today.toISOString().slice(0, 10);
  return records.flatMap((record) => {
    const template = record?.badge_template;
    if (
      record?.state !== "accepted" ||
      record?.public !== true ||
      !UUID_RE.test(String(record?.id)) ||
      typeof template?.name !== "string" ||
      !DATE_RE.test(String(record?.issued_at_date))
    ) {
      return [];
    }
    const expires = record.expires_at_date;
    if (typeof expires === "string" && expires < day) return [];
    const issuer = issuerOf(record);
    if (!issuer) return [];
    const slug = SLUG_RE.test(String(template.vanity_slug))
      ? template.vanity_slug
      : String(template.id ?? "").toLowerCase();
    if (!SLUG_RE.test(slug)) return [];
    return [
      {
        id: record.id,
        slug,
        name: template.name.trim(),
        issuer,
        issuedOn: record.issued_at_date,
        url: `https://www.credly.com/badges/${record.id}`,
        image: typeof record.image_url === "string" ? record.image_url : null,
      },
    ];
  });
}

/**
 * The snapshot for a username and its badges, oldest first (then by name),
 * so a refresh that finds the same badges writes the same bytes. Pure.
 *
 * @param {string} username - Credly username.
 * @param {readonly CredlyBadge[]} badges - The badges.
 * @returns {CredlySnapshot} The snapshot.
 */
export function snapshotOf(username, badges) {
  return {
    username,
    profileUrl: credlyProfileUrl(username),
    badges: badges.toSorted(
      (a, b) =>
        a.issuedOn.localeCompare(b.issuedOn) || a.name.localeCompare(b.name),
    ),
  };
}

/**
 * Serializes a snapshot the way the committed file is written.
 *
 * @param {CredlySnapshot} snapshot - The snapshot.
 * @returns {string} JSON with a final newline.
 */
export function serializeSnapshot(snapshot) {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

/**
 * Asks Credly for every public badge of a profile.
 *
 * @param {string} username - Credly username.
 * @param {object} [options] - Options.
 * @param {typeof fetch} [options.fetchImpl] - Injectable `fetch`.
 * @param {Date} [options.today] - Reference day for expiry.
 * @returns {Promise<CredlyBadge[]>} The badges.
 * @throws {Error} When Credly does not answer with the expected JSON.
 */
export async function fetchCredlyBadges(
  username,
  { fetchImpl = fetch, today = new Date() } = {},
) {
  if (!USERNAME_RE.test(username)) {
    throw new Error(`invalid Credly username "${username}"`);
  }
  const badges = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await fetchImpl(
      `${credlyProfileUrl(username)}/badges.json?page=${page}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "error",
      },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    if (!Array.isArray(body?.data)) {
      throw new TypeError("the response has no data array");
    }
    badges.push(...shapeCredlyBadges(body.data, today));
    const totalPages = Number(body.metadata?.total_pages ?? 1);
    if (!Number.isFinite(totalPages) || page >= totalPages) break;
  }
  return badges;
}

/**
 * The Credly username in socials.yaml, or null when there is none.
 *
 * @param {string} root - Repository root.
 * @returns {string | null} The username.
 */
export function readCredlyUsername(root) {
  try {
    const socials = loadYaml(
      fs.readFileSync(path.join(root, SOCIALS_PATH), "utf8"),
    );
    const username = socials?.credly_username;
    return typeof username === "string" && USERNAME_RE.test(username)
      ? username
      : null;
  } catch {
    return null;
  }
}

/**
 * The committed snapshot, or null when it is missing or unreadable.
 *
 * @param {string} root - Repository root.
 * @returns {CredlySnapshot | null} The snapshot.
 */
export function readCredlySnapshot(root) {
  try {
    const snapshot = JSON.parse(
      fs.readFileSync(path.join(root, CREDLY_SNAPSHOT_PATH), "utf8"),
    );
    return Array.isArray(snapshot?.badges) ? snapshot : null;
  } catch {
    return null;
  }
}

/**
 * Regenerates public/identity/person.jsonld, whose `hasCredential` reads the
 * snapshot.
 *
 * @param {string} root - Repository root.
 * @returns {boolean} Whether the generator succeeded.
 */
function regenerateIdentityFile(root) {
  const result = spawnSync(
    process.execPath,
    [path.join(root, "scripts/ci/build-identity.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  return result.status === 0;
}

/**
 * Refreshes the snapshot from Credly at build time, then makes sure each
 * badge's artwork is on disk. Never throws: a Credly that cannot be reached
 * keeps the committed snapshot.
 *
 * @param {object} [options] - Options.
 * @param {string} [options.root] - Repository root.
 * @param {typeof fetch} [options.fetchImpl] - Injectable `fetch`.
 * @param {Date} [options.today] - Reference day for expiry.
 * @param {(line: string) => void} [options.log] - Progress sink.
 * @param {(line: string) => void} [options.warn] - Warning sink.
 * @param {(root: string) => boolean} [options.regenerateIdentity] - Injectable
 *   identity generator (tests).
 * @returns {Promise<{changed: boolean, badges: number}>} Whether the snapshot
 *   was rewritten, and how many badges it holds.
 */
export async function refreshCredlySnapshot({
  root = process.cwd(),
  fetchImpl = fetch,
  today = new Date(),
  log = () => {},
  warn = console.warn,
  regenerateIdentity = regenerateIdentityFile,
} = {}) {
  const previous = readCredlySnapshot(root);
  const username = readCredlyUsername(root);
  if (!username) {
    log(`  No credly_username in ${SOCIALS_PATH}; Credly skipped.`);
    return { changed: false, badges: previous?.badges.length ?? 0 };
  }
  let next;
  try {
    next = snapshotOf(
      username,
      await fetchCredlyBadges(username, { fetchImpl, today }),
    );
  } catch (error) {
    const message = (
      error instanceof Error ? error.message : String(error)
    ).replaceAll(/[\r\n\t]+/g, " ");
    warn(
      `  Could not read the Credly badges (${message}); keeping ${CREDLY_SNAPSHOT_PATH}.`,
    );
    await ensureCredlyBadgeImages(previous?.badges ?? [], { root, log, warn });
    return { changed: false, badges: previous?.badges.length ?? 0 };
  }
  const text = serializeSnapshot(next);
  const changed = previous === null || serializeSnapshot(previous) !== text;
  if (changed) {
    const target = path.join(root, CREDLY_SNAPSHOT_PATH);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, target);
    log(
      `  ✓ Wrote ${CREDLY_SNAPSHOT_PATH} (${next.badges.length} badge(s), was ${previous?.badges.length ?? 0}).`,
    );
    if ((previous?.badges.length ?? 0) > next.badges.length) {
      warn(
        `  Credly lists fewer badges than ${CREDLY_SNAPSHOT_PATH} held: a badge was hidden, revoked or expired.`,
      );
    }
    if (!regenerateIdentity(root)) {
      warn(
        "  Could not regenerate public/identity/person.jsonld; run `pnpm run identity:build`.",
      );
    }
  } else {
    log(`  ✓ Credly: ${next.badges.length} badge(s), unchanged.`);
  }
  await ensureCredlyBadgeImages(next.badges, { root, log, warn });
  return { changed, badges: next.badges.length };
}

/**
 * Whether Credly now lists a different set of badges than the committed
 * snapshot, for the scheduled rebuild. A Credly that cannot be reached
 * counts as unchanged. Never throws.
 *
 * @param {object} [options] - Options.
 * @param {string} [options.root] - Repository root.
 * @param {typeof fetch} [options.fetchImpl] - Injectable `fetch`.
 * @param {Date} [options.today] - Reference day for expiry.
 * @returns {Promise<boolean>} Whether a rebuild would change the badges.
 */
export async function credlyBadgesChanged({
  root = process.cwd(),
  fetchImpl = fetch,
  today = new Date(),
} = {}) {
  const username = readCredlyUsername(root);
  if (!username) return false;
  try {
    const next = snapshotOf(
      username,
      await fetchCredlyBadges(username, { fetchImpl, today }),
    );
    const previous = readCredlySnapshot(root);
    return previous === null
      ? next.badges.length > 0
      : serializeSnapshot(previous) !== serializeSnapshot(next);
  } catch {
    return false;
  }
}

// Standalone: `node scripts/credly/badges.mjs` refreshes the snapshot by hand.
if (import.meta.url === `file://${process.argv[1]}`) {
  await refreshCredlySnapshot({
    log: (line) => console.log(line),
    warn: (line) => console.warn(line),
  });
}
