/**
 * Guards the display projection that decides whether the scheduled rebuild
 * runs: volatile fields must never move the hash, displayed ones must.
 *
 * @module
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, test } from "node:test";

import {
  collectedDatasetSource,
  compactStars,
  DATASET_SOURCE,
  datasetSource,
  decideRebuild,
  describeNonLiveBuild,
  displayChangedAt,
  hashProjection,
  isNonLiveState,
  readState,
  recordBuiltDataset,
  resolveMaxAgeDays,
  resolveStatePath,
  stableStringify,
} from "./rebuild-state.mjs";

/** A small dataset shaped like `projects-contributions.json`. */
function makeDataset() {
  return {
    schemaVersion: 1,
    generatedAt: "2026-09-26T20:35:39.488Z",
    asOf: "2026-09-26T13:03:19",
    source: "live",
    summary: {
      contributionTotals: {
        prMerged: 59,
        prOpen: 21,
        prClosed: 19,
        issuesOpen: 26,
        issuesClosed: 19,
        repos: 54,
      },
      codeVsListingSplit: {
        codeOrDocs: { merged: 45, open: 16, medianHoursToMerge: 49.7 },
        listing: { merged: 14, open: 5, medianHoursToMerge: 8.8 },
      },
      answersCount: 2,
      discussionTotals: { comments: 99, discussions: 75, repos: 52 },
    },
    highlights: [
      {
        repo: "acmesh-official/acme.sh",
        number: 7237,
        kind: "pull_request",
        platform: "github",
        why: { en: "Why", es: "Por qué" },
        headline: { en: "Headline", es: "Titular" },
        domain: { en: "Certificates", es: "TLS" },
        tags: ["ACME"],
        redacted: false,
        merged: 1,
        mergedFrom: "2026-09-10T13:56:24.000Z",
        mergedTo: "2026-09-10T13:56:24.000Z",
        refs: [{ number: 7237, title: "Poll the current order" }],
      },
    ],
    alsoNotable: [
      {
        repo: "gitlab-org/gitaly",
        number: 9429,
        kind: "pull_request",
        platform: "gitlab",
        why: { en: "One line", es: "Una línea" },
        tags: [],
        redacted: false,
        merged: 1,
        mergedFrom: "2026-11-02T10:00:00.000Z",
        mergedTo: "2026-11-02T10:00:00.000Z",
        refs: [{ number: 9429, title: "pktline" }],
      },
    ],
    contributedTo: [
      {
        project: "acme.sh",
        repo: "acmesh-official/acme.sh",
        platform: "github",
        merged: 1,
        lastMergedAt: "2026-09-10T13:56:24",
        stars: 38_012,
      },
      {
        project: "Beszel",
        repo: "henrygd/beszel",
        platform: "github",
        merged: 2,
        lastMergedAt: "2026-09-12T10:00:00",
        stars: 708,
      },
    ],
    securityAdvisories: {
      published: [
        {
          ghsa: "GHSA-aaaa-bbbb-cccc",
          fullName: "x/y",
          summary: "Path traversal",
          url: "https://github.com/x/y/security/advisories/GHSA-aaaa-bbbb-cccc",
          severity: "high",
          cvss: 8.8,
          cwes: ["CWE-22"],
          credit: "reporter",
          publishedAt: "2026-11-14T22:13:57.000Z",
        },
      ],
      pending: 5,
    },
    acceptedAnswers: [
      {
        fullName: "a/b",
        number: 1,
        title: "Q",
        answerUrl: "https://example.com/1",
        answeredAt: "2026-09-26T17:20:47",
      },
      {
        fullName: "c/d",
        number: 2,
        title: "Q2",
        answerUrl: "https://example.com/2",
        answeredAt: "2026-09-25T17:20:47",
      },
    ],
    ledgerByYear: {
      2026: {
        "acme.sh": [
          {
            platform: "github",
            kind: "pull_request",
            state: "merged",
            fullName: "acmesh-official/acme.sh",
            number: 7237,
            createdAt: "2026-09-06T17:45:57.000Z",
            hoursToMerge: 90.1,
            comments: 0,
            title: "Poll the order",
            redacted: false,
          },
          {
            platform: "github",
            kind: "pull_request",
            state: "open",
            fullName: "acmesh-official/acme.sh",
            number: 7300,
            createdAt: "2026-09-20T17:45:57.000Z",
            hoursToMerge: null,
            comments: 1,
            title: "Another fix",
            redacted: false,
          },
        ],
      },
    },
    issuesByProject: { Kong: { open: 1, closed: 0 } },
    listingsByOwnProject: {
      phonometry: {
        "conda-forge": {
          fullName: "conda-forge/staged-recipes",
          merged: 0,
          open: 1,
        },
      },
    },
    achievements: [
      {
        platform: "github",
        achievement: "pair-extraordinaire",
        name: "Pair Extraordinaire",
        tierNumber: 3,
        tierName: "silver",
        count: 33,
        nextThreshold: 48,
        percent: 68.8,
        agrees: true,
      },
      {
        platform: "github",
        achievement: "galaxy-brain",
        name: "Galaxy Brain",
        tierNumber: 2,
        tierName: "bronze",
        count: 11,
        nextThreshold: 16,
        percent: 68.8,
        agrees: true,
      },
    ],
    communityContributors: { issues: [], prs: [] },
    upstreamLandedCommits: [],
    dependabot: { perRepo: [], total: 96, medianDays: 4.5, within7Days: 70 },
    maintenance: [
      {
        repo: "gitlab-mcp-server",
        activeDays12m: 94,
        ciPassRate90d: { ok: 533, ko: 17, pct: 96.9 },
      },
    ],
    cardFacts: {
      ghchronicle: { stars: 0, stars30d: 0, releaseTag: "v2.5.1" },
      "portainer-mcp": { stars: 3, stars30d: 1, releaseTag: null },
    },
    gitlab: { fetchedAt: "2026-09-26T20:35:39.324Z", items: [] },
  };
}

/**
 * Hash of a dataset after applying `mutate` to a fresh copy.
 *
 * @param {(dataset: any) => void} mutate - Mutation.
 * @returns {string} Projection hash.
 */
function hashAfter(mutate) {
  const dataset = makeDataset();
  mutate(dataset);
  return hashProjection(dataset).projectionHash;
}

const BASE = hashProjection(makeDataset()).projectionHash;

test("a repeated GitLab award changes the hash; a missing count reads as once", () => {
  // `null` leaves the field out, as datasets written before it was added.
  const withCustodian = (timesAwarded) => (d) => {
    d.achievements.push({
      platform: "gitlab",
      achievement: "gitlab-codebase-custodian",
      name: "Codebase Custodian",
      tierNumber: 1,
      tierName: "default",
      count: null,
      nextThreshold: 0,
      percent: 0,
      agrees: false,
      awardedAt: "2026-11-20T09:10:10Z",
      ...(timesAwarded !== null && { timesAwarded }),
    });
  };
  const once = hashAfter(withCustodian(1));
  assert.equal(hashAfter(withCustodian(null)), once);
  assert.notEqual(hashAfter(withCustodian(2)), once);
});

test("compactStars matches formatCompactStars' rounding", () => {
  assert.equal(compactStars(708), "708");
  assert.equal(compactStars(38_012), "38k");
  assert.equal(compactStars(38_044), "38k");
  assert.equal(compactStars(38_050), "38.1k");
  assert.equal(compactStars(5249), "5.2k");
  assert.equal(compactStars(null), null);
});

test("stableStringify ignores key order", () => {
  assert.equal(
    stableStringify({ b: 1, a: { d: [2, 1], c: null } }),
    stableStringify({ a: { c: null, d: [2, 1] }, b: 1 }),
  );
});

test("volatile fields do not change the hash", () => {
  const volatile = [
    (d) => (d.generatedAt = "2026-09-27T04:30:00.000Z"),
    (d) => (d.asOf = "2026-09-27T04:00:00"),
    (d) => (d.ledgerByYear[2026]["acme.sh"][0].comments = 12),
    (d) => (d.ledgerByYear[2026]["acme.sh"][0].hoursToMerge = 1),
    (d) => (d.summary.codeVsListingSplit.codeOrDocs.medianHoursToMerge = 10),
    (d) => (d.summary.discussionTotals.comments = 150),
    (d) => (d.maintenance[0].activeDays12m = 95),
    (d) => (d.maintenance[0].ciPassRate90d.pct = 97.1),
    (d) => {
      d.communityContributors.issues.push({ repo: "x", people: 1 });
    },
    (d) => {
      d.upstreamLandedCommits.push({ fullName: "a/b", commits: 1 });
    },
    (d) => (d.dependabot.total = 97),
    (d) => (d.gitlab.fetchedAt = "2026-09-27T00:00:00Z"),
    // The twin prints the live tokens; only whether a row shows is built in.
    (d) => (d.cardFacts["portainer-mcp"].stars = 4),
    (d) => (d.cardFacts["portainer-mcp"].stars30d = 2),
    (d) => (d.cardFacts.ghchronicle.releaseTag = "v2.6.0"),
    // Where the data came from is the state's business, not the page's.
    (d) => (d.source = "fixture"),
    (d) => (d.acceptedAnswers[0].title = "Edited question"),
    (d) => (d.contributedTo[0].stars = 38_044),
    // Listing and packaging PRs are not displayed any more.
    (d) => (d.listingsByOwnProject.phonometry["conda-forge"].merged = 1),
    (d) => (d.summary.codeVsListingSplit.listing.merged = 15),
    // More merges for the strip's leader: the order it prints stays.
    (d) => (d.contributedTo[1].merged = 3),
    // Galaxy Brain prints the accepted-answers count, not its own count.
    (d) => (d.achievements[1].count = 12),
    (d) => (d.achievements[0].percent = 70),
    // The card prints the merge month, not the moment.
    (d) => (d.highlights[0].mergedFrom = "2026-09-30T23:00:00.000Z"),
    // Ledger order as returned by the query is not displayed order.
    (d) => {
      d.ledgerByYear[2026]["acme.sh"] =
        d.ledgerByYear[2026]["acme.sh"].toReversed();
    },
  ];
  for (const mutate of volatile) {
    assert.equal(hashAfter(mutate), BASE, mutate.toString());
  }
});

test("displayed changes do change the hash", () => {
  const displayed = [
    (d) => {
      d.ledgerByYear[2026]["acme.sh"].push({
        platform: "github",
        kind: "pull_request",
        state: "open",
        fullName: "acmesh-official/acme.sh",
        number: 7400,
        createdAt: "2026-09-26T00:00:00.000Z",
        title: "New PR",
        redacted: false,
      });
    },
    (d) => (d.ledgerByYear[2026]["acme.sh"][1].state = "merged"),
    (d) => (d.ledgerByYear[2026]["acme.sh"][1].title = "Renamed"),
    (d) => {
      d.acceptedAnswers.push({
        fullName: "e/f",
        number: 3,
        title: "Q3",
        answerUrl: "https://example.com/3",
        answeredAt: "2026-09-27T00:00:00",
      });
    },
    (d) => (d.achievements[0].tierName = "gold"),
    (d) => (d.achievements[0].tierNumber = 4),
    (d) => (d.achievements[0].count = 34),
    (d) => (d.contributedTo[0].stars = 38_050),
    (d) => (d.contributedTo[1].stars = 709),
    (d) => {
      d.contributedTo = d.contributedTo.toReversed();
    },
    (d) => (d.contributedTo[0].lastMergedAt = "2026-10-01T00:00:00"),
    // The strip ranks by merges: a tie (2 and 2) goes to the starrier acme.sh.
    (d) => (d.contributedTo[0].merged = 2),
    // asOf is not projected, but a project leaving the strip's 12-month
    // window is: acme.sh's last merge is 2026-09-10.
    (d) => (d.asOf = "2027-09-11T00:00:00"),
    (d) => (d.issuesByProject.Kong.closed = 1),
    // A report going into triage, and one being published.
    (d) => (d.securityAdvisories.pending = 6),
    (d) => (d.securityAdvisories.published[0].severity = "critical"),
    (d) => {
      d.securityAdvisories.published.push({
        ...d.securityAdvisories.published[0],
        ghsa: "GHSA-dddd-eeee-ffff",
      });
    },
    (d) => (d.summary.contributionTotals.prMerged = 60),
    (d) => (d.summary.answersCount = 3),
    (d) => (d.highlights[0].why.en = "New reason"),
    (d) => (d.highlights[0].headline.es = "Otro titular"),
    (d) => (d.highlights[0].domain.en = "TLS"),
    (d) => (d.highlights[0].tags = ["ACME", "DNS"]),
    (d) => (d.highlights[0].merged = 2),
    (d) => (d.highlights[0].mergedTo = "2026-10-01T00:00:00.000Z"),
    (d) => (d.highlights[0].refs[0].title = "Another title"),
    (d) => (d.alsoNotable[0].why.en = "Another line"),
    (d) => d.alsoNotable.pop(),
    // A card row appearing or disappearing in the markdown twin (N7).
    (d) => (d.cardFacts.ghchronicle.stars = 1),
    (d) => (d.cardFacts["portainer-mcp"].stars30d = 0),
    (d) => (d.cardFacts["portainer-mcp"].releaseTag = "v0.1.0"),
  ];
  for (const mutate of displayed) {
    assert.notEqual(hashAfter(mutate), BASE, mutate.toString());
  }
});

test("section hashes name the part that changed", () => {
  const before = hashProjection(makeDataset());
  const dataset = makeDataset();
  dataset.ledgerByYear[2026]["acme.sh"][1].state = "merged";
  const decision = decideRebuild({
    state: { ...before, builtAt: new Date().toISOString() },
    current: hashProjection(dataset),
  });
  assert.equal(decision.reason, "changed");
  assert.deepEqual(decision.changedSections, ["ledger"]);
});

test("decideRebuild: equal and fresh means no rebuild", () => {
  const current = hashProjection(makeDataset());
  const now = new Date("2026-09-27T04:30:00Z");
  const decision = decideRebuild({
    state: { ...current, builtAt: "2026-09-25T04:30:00Z" },
    current,
    now,
  });
  assert.equal(decision.rebuild, false);
  assert.equal(decision.reason, "unchanged");
  assert.equal(decision.ageDays, 2);
});

test("decideRebuild: different hash rebuilds", () => {
  const current = hashProjection(makeDataset());
  const decision = decideRebuild({
    state: {
      projectionHash: "0".repeat(64),
      builtAt: "2026-09-26T00:00:00Z",
    },
    current,
    now: new Date("2026-09-27T00:00:00Z"),
  });
  assert.equal(decision.rebuild, true);
  assert.equal(decision.reason, "changed");
});

test("decideRebuild: older than the max age rebuilds", () => {
  const current = hashProjection(makeDataset());
  const state = { ...current, builtAt: "2026-09-19T00:00:00Z" };
  const now = new Date("2026-09-27T00:00:00Z");
  assert.equal(decideRebuild({ state, current, now }).reason, "stale");
  assert.equal(
    decideRebuild({ state, current, now, maxAgeDays: 10 }).reason,
    "unchanged",
  );
  assert.equal(
    decideRebuild({ state: { ...state, builtAt: "garbage" }, current, now })
      .reason,
    "stale",
  );
});

test("decideRebuild: missing state rebuilds", () => {
  const current = hashProjection(makeDataset());
  assert.equal(decideRebuild({ state: null, current }).reason, "no-state");
  assert.equal(decideRebuild({ state: {}, current }).reason, "no-state");
});

describe("a live build that did not render collected data", () => {
  const current = hashProjection(makeDataset());
  const now = new Date("2026-09-30T04:30:00Z");

  it("always rebuilds, however fresh, and names the source", () => {
    for (const source of ["fixture", "gitlab-fixture", "unknown"]) {
      const decision = decideRebuild({
        state: { source, builtAt: "2026-09-29T16:30:00Z", asOf: null },
        current,
        now,
      });
      assert.equal(decision.rebuild, true, source);
      assert.equal(decision.reason, "not-live", source);
      assert.equal(decision.source, source);
      assert.equal(decision.ageDays, 0.5);
    }
  });

  it("wins over a projection that happens to match", () => {
    // Defensive: a non-live state never carries a projection, but if one
    // did, matching it must not keep the fixture served.
    const decision = decideRebuild({
      state: { ...current, source: "fixture", builtAt: now.toISOString() },
      current,
      now,
    });
    assert.equal(decision.reason, "not-live");
  });

  it("leaves live and legacy states to the projection comparison", () => {
    const live = { ...current, builtAt: "2026-09-29T04:30:00Z" };
    for (const state of [live, { ...live, source: "live" }]) {
      assert.equal(isNonLiveState(state), false);
      assert.equal(decideRebuild({ state, current, now }).reason, "unchanged");
    }
    assert.equal(isNonLiveState(null), false);
    assert.equal(isNonLiveState({ source: "fixture" }), true);
  });
});

test("datasetSource trusts only the stamps build-data writes", () => {
  assert.equal(datasetSource({ source: "live" }), DATASET_SOURCE.live);
  assert.equal(datasetSource({ source: "fixture" }), DATASET_SOURCE.fixture);
  assert.equal(
    datasetSource({ source: "gitlab-fixture" }),
    DATASET_SOURCE.gitlabFixture,
  );
  // No stamp, or one nobody writes, fails safe: not live.
  assert.equal(datasetSource({}), DATASET_SOURCE.unknown);
  assert.equal(datasetSource({ source: "LIVE" }), DATASET_SOURCE.unknown);
  assert.equal(datasetSource(null), DATASET_SOURCE.unknown);
});

test("collectedDatasetSource: only a fully collected dataset is live", () => {
  // The stamp collectDataset writes, both ways, and what each one means
  // once it is read back from the dataset and recorded.
  const live = collectedDatasetSource({ gitlabFromFixture: false });
  const partial = collectedDatasetSource({ gitlabFromFixture: true });
  assert.equal(live, DATASET_SOURCE.live);
  assert.equal(partial, DATASET_SOURCE.gitlabFixture);
  assert.equal(datasetSource({ source: live }), DATASET_SOURCE.live);
  assert.equal(
    datasetSource({ source: partial }),
    DATASET_SOURCE.gitlabFixture,
  );
  assert.equal(isNonLiveState({ source: live }), false);
  assert.equal(isNonLiveState({ source: partial }), true);
});

test("describeNonLiveBuild says what was served and what happens next", () => {
  const lines = describeNonLiveBuild({
    source: "fixture",
    builtAt: "2026-09-30T10:00:00.000Z",
    asOf: "2026-09-27T13:58:22",
  });
  const text = lines.join("\n");
  assert.match(text, /NOT LIVE DATA/);
  assert.match(text, /committed fixture/);
  assert.match(text, /as of 2026-09-27T13:58:22/);
  assert.match(text, /jmrp-contributions-rebuild/);
  assert.match(text, /pnpm build/);
  assert.match(
    describeNonLiveBuild({ source: "gitlab-fixture", builtAt: "x" }).join(" "),
    /GitLab\.com part of the committed fixture.*an unknown date/,
  );
  assert.match(
    describeNonLiveBuild({ source: "unknown", builtAt: "x" })[0],
    /no source stamp/,
  );
  for (const line of lines) assert.doesNotMatch(line, /\u{2014}/u);
});

test("env overrides for state path and max age", () => {
  assert.equal(
    resolveStatePath({ GHC_REBUILD_STATE: "/srv/state/x.json" }),
    "/srv/state/x.json",
  );
  assert.equal(resolveStatePath({}), "/var/lib/jmrp.io/ghc/rebuild-state.json");
  assert.equal(resolveMaxAgeDays({ GHC_REBUILD_MAX_AGE_DAYS: "3" }), 3);
  assert.equal(resolveMaxAgeDays({ GHC_REBUILD_MAX_AGE_DAYS: "nope" }), 7);
  assert.equal(resolveMaxAgeDays({}), 7);
});

test("recordBuiltDataset writes a state readState accepts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rebuild-state-"));
  try {
    const datasetPath = path.join(dir, "dataset.json");
    fs.writeFileSync(datasetPath, JSON.stringify(makeDataset()));
    const statePath = path.join(dir, "nested", "state.json");
    const now = new Date("2026-09-27T04:30:00Z");
    recordBuiltDataset({ datasetPath, statePath, now });
    const state = readState(statePath);
    assert.equal(state?.projectionHash, BASE);
    assert.equal(state?.builtAt, now.toISOString());
    assert.equal(state?.source, "live");
    assert.equal(isNonLiveState(state), false);
    assert.equal(readState(path.join(dir, "missing.json")), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("recordBuiltDataset records no projection for a dataset that is not live", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rebuild-state-"));
  try {
    const statePath = path.join(dir, "state.json");
    const now = new Date("2026-09-30T17:20:00Z");
    const cases = [
      ["fixture", { source: "fixture" }],
      ["gitlab-fixture", { source: "gitlab-fixture" }],
      // Written before the stamp existed, or copied by hand.
      ["unknown", { source: undefined }],
    ];
    for (const [expected, patch] of cases) {
      const datasetPath = path.join(dir, `${expected}.json`);
      fs.writeFileSync(
        datasetPath,
        JSON.stringify({ ...makeDataset(), ...patch }),
      );
      const returned = recordBuiltDataset({ datasetPath, statePath, now });
      const state = readState(statePath);
      assert.deepEqual(state, returned, expected);
      assert.deepEqual(state, {
        source: expected,
        builtAt: now.toISOString(),
        asOf: "2026-09-26T13:03:19",
      });
      assert.equal(isNonLiveState(state), true);
      // The next scheduled check rebuilds even though the data matches.
      assert.equal(
        decideRebuild({ state, current: hashProjection(makeDataset()), now })
          .reason,
        "not-live",
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("displayChangedAt", () => {
  const dataset = { highlights: [], contributedTo: [], summary: {} };
  const now = new Date("2026-09-28T04:30:00Z");

  it("keeps the live build's moment while the projection is unchanged", () => {
    const { projectionHash } = hashProjection(dataset);
    assert.equal(
      displayChangedAt(
        dataset,
        {
          projectionHash,
          builtAt: "2026-09-27T15:00:00.000Z",
          displayChangedAt: "2026-09-20T10:00:00.000Z",
        },
        now,
      ),
      "2026-09-20T10:00:00.000Z",
    );
    // A state written before the field existed falls back to builtAt.
    assert.equal(
      displayChangedAt(
        dataset,
        { projectionHash, builtAt: "2026-09-27T15:00:00.000Z" },
        now,
      ),
      "2026-09-27T15:00:00.000Z",
    );
  });

  it("is now when what the pages show changed, or with no state", () => {
    assert.equal(
      displayChangedAt(dataset, { projectionHash: "other", builtAt: "x" }, now),
      now.toISOString(),
    );
    assert.equal(displayChangedAt(dataset, null, now), now.toISOString());
  });

  it("is now after a fixture build: the pages move back to collected data", () => {
    assert.equal(
      displayChangedAt(
        dataset,
        { source: "fixture", builtAt: "2026-09-27T15:00:00.000Z", asOf: null },
        now,
      ),
      now.toISOString(),
    );
  });
});
