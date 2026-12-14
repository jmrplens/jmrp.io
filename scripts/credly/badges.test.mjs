import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  credlyBadgeFileName,
  isCredlyBadgeUrl,
} from "../ghc/fetch-achievement-badges.mjs";
import { describeDecision } from "../ghc/rebuild-if-changed.mjs";
import { badgeCredentials } from "../utils/person-schema.mjs";
import {
  CREDLY_SNAPSHOT_PATH,
  credlyBadgesChanged,
  fetchCredlyBadges,
  refreshCredlySnapshot,
  serializeSnapshot,
  shapeCredlyBadges,
  snapshotOf,
} from "./badges.mjs";

const TODAY = new Date("2026-12-14T08:00:00Z");
const ZEPHYR_ID = "814bfa33-aef9-4746-a407-9c7199349097";
const ZEPHYR_IMAGE =
  "https://images.credly.com/images/a77b7f85-70b0-42ab-9519-67ee509fbc0c/image.png";

/**
 * A badge record shaped like Credly's badges.json (trimmed to the fields read).
 *
 * @param {object} [overrides] - Fields to replace.
 * @returns {object} The record.
 */
function record(overrides = {}) {
  return {
    id: ZEPHYR_ID,
    state: "accepted",
    public: true,
    issued_at_date: "2026-12-09",
    expires_at_date: null,
    image_url: ZEPHYR_IMAGE,
    issuer: {
      entities: [
        {
          primary: true,
          entity: {
            name: "The Linux Foundation",
            vanity_url: "https://www.credly.com/org/the-linux-foundation",
          },
        },
      ],
    },
    badge_template: {
      id: "b6c5f0c4-0000-4000-8000-000000000000",
      name: "Zephyr Technical Contributor",
      vanity_slug: "zephyr-technical-contributor",
    },
    ...overrides,
  };
}

const ZEPHYR = {
  id: ZEPHYR_ID,
  slug: "zephyr-technical-contributor",
  name: "Zephyr Technical Contributor",
  issuer: {
    name: "The Linux Foundation",
    url: "https://www.credly.com/org/the-linux-foundation",
  },
  issuedOn: "2026-12-09",
  url: `https://www.credly.com/badges/${ZEPHYR_ID}`,
  image: ZEPHYR_IMAGE,
};

/**
 * A fake `fetch` serving badges.json pages in order.
 *
 * @param {readonly object[]} pages - One response body per page.
 * @param {string[]} [seen] - Collects the requested URLs.
 * @returns {typeof fetch} The fake.
 */
function fakeFetch(pages, seen = []) {
  return async (url) => {
    seen.push(String(url));
    const page = Number(new URL(url).searchParams.get("page"));
    const body = pages[page - 1];
    return body
      ? { ok: true, status: 200, json: async () => body }
      : { ok: false, status: 404, json: async () => ({}) };
  };
}

/**
 * A temporary repository root holding socials.yaml and, optionally, a snapshot.
 *
 * @param {object | null} snapshot - The committed snapshot, or null for none.
 * @returns {string} The root.
 */
function tempRoot(snapshot) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "credly-"));
  fs.mkdirSync(path.join(root, "src/content/site_config"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "src/content/site_config/socials.yaml"),
    "credly_username: jmrplens\n",
  );
  // An artwork file on disk, so no test downloads one.
  fs.mkdirSync(path.join(root, "src/assets/achievements"), { recursive: true });
  fs.writeFileSync(
    path.join(
      root,
      "src/assets/achievements",
      credlyBadgeFileName(ZEPHYR.slug),
    ),
    "png",
  );
  if (snapshot) {
    fs.mkdirSync(path.join(root, "src/data"), { recursive: true });
    fs.writeFileSync(
      path.join(root, CREDLY_SNAPSHOT_PATH),
      serializeSnapshot(snapshot),
    );
  }
  return root;
}

test("shapeCredlyBadges keeps the fields the site prints", () => {
  assert.deepEqual(shapeCredlyBadges([record()], TODAY), [ZEPHYR]);
});

test("pending, private, expired and malformed badges are dropped", () => {
  const kept = shapeCredlyBadges(
    [
      record({ state: "pending" }),
      record({ public: false }),
      record({ expires_at_date: "2026-12-13" }),
      record({ id: "not-a-uuid" }),
      record({ issuer: { entities: [] } }),
      record({ issued_at_date: "yesterday" }),
      record({ expires_at_date: "2026-12-14" }),
    ],
    TODAY,
  );
  // Only the one that expires today is still held.
  assert.equal(kept.length, 1);
});

test("an issuer page off credly.com is not kept", () => {
  const [badge] = shapeCredlyBadges(
    [
      record({
        issuer: {
          entities: [
            { entity: { name: "Org", vanity_url: "https://evil.example/org" } },
          ],
        },
      }),
    ],
    TODAY,
  );
  assert.deepEqual(badge.issuer, { name: "Org", url: null });
});

test("snapshotOf sorts oldest first, so a refresh writes the same bytes", () => {
  const later = { ...ZEPHYR, id: "x", name: "B", issuedOn: "2027-01-01" };
  const snapshot = snapshotOf("jmrplens", [later, ZEPHYR]);
  assert.equal(snapshot.profileUrl, "https://www.credly.com/users/jmrplens");
  assert.deepEqual(
    snapshot.badges.map((b) => b.issuedOn),
    ["2026-12-09", "2027-01-01"],
  );
});

test("fetchCredlyBadges follows the pages Credly reports", async () => {
  const seen = [];
  const badges = await fetchCredlyBadges("jmrplens", {
    today: TODAY,
    fetchImpl: fakeFetch(
      [
        { data: [record()], metadata: { total_pages: 2 } },
        {
          data: [record({ id: "11111111-2222-4333-8444-555555555555" })],
          metadata: { total_pages: 2 },
        },
      ],
      seen,
    ),
  });
  assert.equal(badges.length, 2);
  assert.deepEqual(seen, [
    "https://www.credly.com/users/jmrplens/badges.json?page=1",
    "https://www.credly.com/users/jmrplens/badges.json?page=2",
  ]);
});

test("fetchCredlyBadges rejects a bad answer and a bad username", async () => {
  await assert.rejects(
    fetchCredlyBadges("jmrplens", { fetchImpl: fakeFetch([]) }),
    /HTTP 404/,
  );
  await assert.rejects(
    fetchCredlyBadges("jmrplens", { fetchImpl: fakeFetch([{ nope: 1 }]) }),
    /no data array/,
  );
  await assert.rejects(fetchCredlyBadges("../x", {}), /invalid/);
});

test("refreshCredlySnapshot writes a new badge and regenerates the identity", async () => {
  const root = tempRoot(snapshotOf("jmrplens", []));
  let regenerated = 0;
  const result = await refreshCredlySnapshot({
    root,
    today: TODAY,
    fetchImpl: fakeFetch([{ data: [record()], metadata: { total_pages: 1 } }]),
    regenerateIdentity: () => {
      regenerated += 1;
      return true;
    },
  });
  assert.deepEqual(result, { changed: true, badges: 1 });
  assert.equal(regenerated, 1);
  const written = JSON.parse(
    fs.readFileSync(path.join(root, CREDLY_SNAPSHOT_PATH), "utf8"),
  );
  assert.deepEqual(written.badges, [ZEPHYR]);
});

test("an unchanged list rewrites nothing", async () => {
  const root = tempRoot(snapshotOf("jmrplens", [ZEPHYR]));
  const result = await refreshCredlySnapshot({
    root,
    today: TODAY,
    fetchImpl: fakeFetch([{ data: [record()], metadata: { total_pages: 1 } }]),
    regenerateIdentity: () => assert.fail("must not regenerate"),
  });
  assert.deepEqual(result, { changed: false, badges: 1 });
});

test("a Credly that cannot be reached keeps the committed snapshot", async () => {
  const root = tempRoot(snapshotOf("jmrplens", [ZEPHYR]));
  const warnings = [];
  const result = await refreshCredlySnapshot({
    root,
    fetchImpl: async () => {
      throw new Error("ENETUNREACH");
    },
    warn: (line) => {
      warnings.push(line);
    },
    regenerateIdentity: () => assert.fail("must not regenerate"),
  });
  assert.deepEqual(result, { changed: false, badges: 1 });
  assert.match(
    warnings[0],
    /ENETUNREACH.*keeping src\/data\/credly-badges\.json/,
  );
});

test("credlyBadgesChanged tells the scheduled rebuild about a new badge", async () => {
  const root = tempRoot(snapshotOf("jmrplens", []));
  const page = fakeFetch([{ data: [record()], metadata: { total_pages: 1 } }]);
  assert.equal(
    await credlyBadgesChanged({ root, today: TODAY, fetchImpl: page }),
    true,
  );
  const same = tempRoot(snapshotOf("jmrplens", [ZEPHYR]));
  assert.equal(
    await credlyBadgesChanged({ root: same, today: TODAY, fetchImpl: page }),
    false,
  );
  const offline = async () => {
    throw new Error("offline");
  };
  assert.equal(await credlyBadgesChanged({ root, fetchImpl: offline }), false);
  assert.match(
    describeDecision({ reason: "credly", ageDays: 1, changedSections: [] }, 7),
    /Credly lists different badges.*rebuild/,
  );
});

test("only images.credly.com artwork is fetched", () => {
  assert.equal(isCredlyBadgeUrl(ZEPHYR_IMAGE), true);
  assert.equal(
    isCredlyBadgeUrl("https://images.credly.com.evil.example/images/x.png"),
    false,
  );
  assert.equal(
    isCredlyBadgeUrl(
      "https://images.credly.com/images/a77b7f85-70b0-42ab-9519-67ee509fbc0c/image.svg",
    ),
    false,
  );
});

test("badgeCredentials states each badge as a credential", () => {
  assert.deepEqual(badgeCredentials([ZEPHYR]), [
    {
      "@type": "EducationalOccupationalCredential",
      name: "Zephyr Technical Contributor",
      credentialCategory: "badge",
      dateCreated: "2026-12-09",
      url: `https://www.credly.com/badges/${ZEPHYR_ID}`,
      recognizedBy: {
        "@type": "Organization",
        name: "The Linux Foundation",
        url: "https://www.credly.com/org/the-linux-foundation",
      },
    },
  ]);
  const [noUrl] = badgeCredentials([
    { ...ZEPHYR, issuer: { name: "Org", url: null } },
  ]);
  assert.deepEqual(noUrl.recognizedBy, {
    "@type": "Organization",
    name: "Org",
  });
});
