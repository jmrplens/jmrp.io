/**
 * Tests for the pure release pick behind `getLatestRelease`: `age_days` is a
 * whole number of days, so two releases shipped the same day tie on it and
 * the version tag must decide (production audit 2026-09-27, N2).
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  compareVersionTags,
  dedupedContributionsCte,
  influxTimeToIso,
  ownRows,
  pickLatestReleases,
  shapeReportedAdvisories,
} from "./queries.mjs";

describe("pickLatestReleases", () => {
  it("takes the latest publication, not the highest tag", () => {
    // ghchronicle v2.5.0 and v2.5.1 shipped the same day, 2 h apart; the
    // floored age_days tied them and the old pick could show v2.5.0.
    const rows = [
      {
        repo: "ghchronicle",
        tag: "v2.5.0",
        publishedAt: "2026-09-25T09:39:01.000Z",
      },
      {
        repo: "ghchronicle",
        tag: "v2.5.1",
        publishedAt: "2026-09-25T11:58:52.000Z",
      },
      {
        repo: "ghchronicle",
        tag: "v2.4.0",
        publishedAt: "2026-09-21T17:36:36.000Z",
      },
    ];
    for (const order of [rows, rows.toReversed()]) {
      assert.equal(pickLatestReleases(order)[0].tag, "v2.5.1");
    }
    const older = [
      { repo: "a", tag: "v9.0.0", publishedAt: "2026-01-01T00:00:00.000Z" },
      { repo: "a", tag: "v1.2.0", publishedAt: "2026-02-01T00:00:00.000Z" },
    ];
    assert.equal(pickLatestReleases(older)[0].tag, "v1.2.0");
  });

  it("breaks an exact-instant tie by the highest version", () => {
    const at = "2026-09-14T23:52:11.000Z";
    const rows = [
      { repo: "a", tag: "v1", publishedAt: at },
      { repo: "a", tag: "v1.0.0", publishedAt: at },
    ];
    assert.equal(pickLatestReleases(rows)[0].tag, "v1.0.0");
    assert.equal(pickLatestReleases(rows.toReversed())[0].tag, "v1.0.0");
  });

  it("returns one row per repo, ordered by repo", () => {
    const rows = [
      { repo: "b", tag: "v1.0.0", publishedAt: "2026-09-01T00:00:00.000Z" },
      { repo: "a", tag: "v2.0.0", publishedAt: "2026-08-01T00:00:00.000Z" },
    ];
    assert.deepEqual(
      pickLatestReleases(rows).map((row) => row.repo),
      ["a", "b"],
    );
  });
});

describe("dedupedContributionsCte", () => {
  /** Runs the CTE over `rows` in SQLite: number → the state it keeps. */
  function keptStates(rows, landed) {
    return keptRows(rows, landed).map(({ number, state }) => [number, state]);
  }

  /** Runs the CTE over `rows` in SQLite. */
  function keptRows(rows, landed) {
    const db = new DatabaseSync(":memory:");
    try {
      db.exec(
        "CREATE TABLE gh_external_contribution (full_name, number, kind, state, time, user, private, owner, seconds_open, seconds_to_merge, comments, title, additions, deletions, changed_files)",
      );
      const insert = db.prepare(
        "INSERT INTO gh_external_contribution VALUES ('o/r', ?, 'pull_request', ?, ?, 'jmrplens', false, 'o', 60, NULL, 0, '', 1, 1, 1)",
      );
      for (const row of rows) insert.run(...row);
      const query = [
        dedupedContributionsCte(landed),
        "SELECT number, state, seconds_to_merge FROM r ORDER BY number",
      ].join(" ");
      return db.prepare(query).all();
    } finally {
      db.close();
    }
  }

  it("counts a landed pull request as merged when it was closed", () => {
    const at = "2026-12-29T04:54:05";
    const landed = new Map([
      ["o/r#1", "59c4c51"],
      ["o/r#3", "e391dba"],
      ["x/y#2", "0a0a0a0"],
    ]);
    const kept = keptRows(
      [
        // `number` is a tag, so InfluxDB holds it as text.
        ["1", "closed", at],
        ["2", "closed", at],
        ["3", "open", at],
      ],
      landed,
    );
    assert.deepEqual(
      kept.map((r) => [r.number, r.state, r.seconds_to_merge]),
      [
        ["1", "merged", 60],
        ["2", "closed", null],
        // Reopened since the verdict: open, whatever the verdict says.
        ["3", "open", null],
      ],
    );
  });

  it("never puts a malformed key into the query", () => {
    const sql = dedupedContributionsCte(new Map([["o/r#1') OR ('1'='1", "a"]]));
    assert.ok(!sql.includes("OR ('1'"));
  });

  it("prefers the final state when two rows share the latest time", () => {
    // getarcaneapp/arcane#5700: its last open row carries the merge time.
    const at = "2026-12-21T21:11:02";
    const rows = [
      [1, "open", at],
      [1, "merged", at],
      [2, "open", at],
      [2, "closed", at],
      [3, "closed", at],
      [3, "merged", at],
    ];
    for (const order of [rows, rows.toReversed()]) {
      assert.deepEqual(keptStates(order), [
        [1, "merged"],
        [2, "closed"],
        [3, "merged"],
      ]);
    }
  });

  it("leaves out the author's own project kept in another account", () => {
    const sql = dedupedContributionsCte();
    assert.match(sql, /full_name NOT IN \('getarcaneapp\/mcp'\)/u);
    assert.doesNotMatch(sql, /NOT IN[^)]*getarcaneapp\/arcane'/u);
  });

  it("still takes the latest row, whatever its state", () => {
    assert.deepEqual(
      keptStates([
        [1, "closed", "2026-12-01T00:00:00"],
        [1, "open", "2026-12-02T00:00:00"],
      ]),
      [[1, "open"]],
    );
  });
});

describe("ownRows", () => {
  const sql = ownRows("gh_repo").replaceAll(/\s+/gu, " ");

  it("gives a moved repository its roster name in the three columns", () => {
    for (const [column, value] of [
      ["owner", "jmrplens"],
      ["repo", "arcane-mcp"],
      ["full_name", "jmrplens/arcane-mcp"],
    ]) {
      assert.ok(
        sql.includes(
          `CASE full_name WHEN 'getarcaneapp/mcp' THEN '${value}' ELSE ${column} END AS ${column}`,
        ),
        column,
      );
    }
  });

  it("reads each name on its side of the move, so no row counts twice", () => {
    const at = "'2026-12-31T18:10:00Z'";
    assert.ok(
      sql.includes(`NOT (full_name = 'jmrplens/arcane-mcp' AND time >= ${at})`),
    );
    assert.ok(
      sql.includes(`NOT (full_name = 'getarcaneapp/mcp' AND time < ${at})`),
    );
  });
});

describe("influxTimeToIso", () => {
  it("reads a zone-less timestamp as UTC, at any precision", () => {
    assert.equal(
      influxTimeToIso("2026-09-25T11:58:52"),
      "2026-09-25T11:58:52.000Z",
    );
    assert.equal(
      influxTimeToIso("2026-09-27T12:59:41.188292945"),
      "2026-09-27T12:59:41.188Z",
    );
    assert.equal(
      influxTimeToIso("2026-09-25T11:58:52Z"),
      "2026-09-25T11:58:52.000Z",
    );
  });
});

describe("compareVersionTags", () => {
  it("compares segments numerically", () => {
    assert.ok(compareVersionTags("v2.5.10", "v2.5.9") > 0);
    assert.ok(compareVersionTags("v2.5.1", "v2.5.0") > 0);
    assert.ok(compareVersionTags("v2.9.9", "v3.0.0") < 0);
  });

  it("ranks a full version above the floating major tag of the same day", () => {
    assert.ok(compareVersionTags("v1.0.0", "v1") > 0);
  });
});

describe("shapeReportedAdvisories", () => {
  const published = (ghsa, time, extra = {}) => ({
    ghsa,
    full_name: "x/y",
    summary: `Title of ${ghsa}`,
    url: `https://github.com/x/y/security/advisories/${ghsa}`,
    severity: "High",
    cvss: 8.8,
    cwes: "CWE-22, CWE-863",
    credit: "reporter",
    time,
    ...extra,
  });

  it("lists published advisories newest first, dated by their first published snapshot", () => {
    const out = shapeReportedAdvisories(
      [
        { ghsa: "A", advisory_state: "triage", time: "2026-10-01T00:00:00" },
        { ghsa: "A", advisory_state: "published", time: "2026-10-05T10:00:00" },
        { ghsa: "B", advisory_state: "published", time: "2026-11-01T10:00:00" },
      ],
      [
        published("A", "2026-10-05T10:00:00"),
        published("A", "2026-10-09T00:00:00", { summary: "Edited title" }),
        published("B", "2026-11-01T10:00:00", { cvss: null, cwes: "" }),
      ],
    );
    assert.deepEqual(
      out.published.map((a) => [a.ghsa, a.publishedAt, a.summary]),
      [
        ["B", "2026-11-01T10:00:00.000Z", "Title of B"],
        ["A", "2026-10-05T10:00:00.000Z", "Edited title"],
      ],
    );
    assert.equal(out.published[0].cvss, null);
    assert.deepEqual(out.published[0].cwes, []);
    assert.deepEqual(out.published[1].cwes, ["CWE-22", "CWE-863"]);
    assert.equal(out.published[1].severity, "high");
    assert.equal(out.pending, 0);
  });

  it("counts only triage and draft as pending, never closed or withdrawn", () => {
    const out = shapeReportedAdvisories(
      [
        { ghsa: "T", advisory_state: "triage", time: "2026-12-08T00:00:00" },
        { ghsa: "D", advisory_state: "draft", time: "2026-12-08T00:00:00" },
        { ghsa: "C", advisory_state: "triage", time: "2026-11-01T00:00:00" },
        { ghsa: "C", advisory_state: "closed", time: "2026-11-02T00:00:00" },
        { ghsa: "W", advisory_state: "withdrawn", time: "2026-11-02T00:00:00" },
      ],
      [],
    );
    assert.equal(out.pending, 2);
    assert.deepEqual(out.published, []);
  });

  it("a published advisory is never pending, even behind a later triage snapshot", () => {
    const out = shapeReportedAdvisories(
      [
        { ghsa: "P", advisory_state: "published", time: "2026-12-07T23:00:00" },
        { ghsa: "P", advisory_state: "triage", time: "2026-12-08T00:00:00" },
      ],
      [published("P", "2026-12-07T23:00:00")],
    );
    assert.equal(out.pending, 0);
    assert.equal(out.published.length, 1);
  });

  it("drops an advisory withdrawn after publication", () => {
    const out = shapeReportedAdvisories(
      [
        { ghsa: "P", advisory_state: "published", time: "2026-11-01T00:00:00" },
        { ghsa: "P", advisory_state: "withdrawn", time: "2026-11-05T00:00:00" },
      ],
      [published("P", "2026-11-01T00:00:00")],
    );
    assert.deepEqual(out, { published: [], pending: 0 });
  });
});
