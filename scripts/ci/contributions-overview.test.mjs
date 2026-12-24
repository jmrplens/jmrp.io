/**
 * Tests for the summary panel of /projects/contributions/: every figure is
 * counted from the page's own lists, and the ones with nothing behind them
 * are left out.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { contributionsOverview } from "../../src/utils/contributions-overview.ts";

/** Echoes the key's last segment and its parameters. */
const t = (key, params) =>
  [key.split(".").at(-1), ...Object.values(params ?? {})].join(" ");

const input = {
  projects: [
    { platform: "gitlab", merged: 5, open: 2 },
    { platform: "github", merged: 3, open: 0 },
    { platform: "github", merged: 0, open: 1 },
  ],
  issues: { total: 7, open: 3, closed: 4, projects: 2 },
  advisories: {
    published: 2,
    pending: 4,
    severities: [
      { name: "High", count: 1 },
      { name: "Low", count: 1 },
    ],
  },
  languages: [
    ["Go", 2],
    ["C", 1],
    ["Rust", 1],
  ],
};

describe("contributionsOverview", () => {
  it("counts the lists it is given", () => {
    const figures = contributionsOverview(input, t, String);
    assert.deepEqual(
      figures.map(({ section, value }) => [section, value]),
      [
        ["ledger", 8],
        ["ledger", 3],
        ["advisories", 2],
        ["issues", 7],
        ["ledger", 2],
      ],
    );
    assert.deepEqual(figures[0].notes, [
      "overviewOnGitlab 5",
      "overviewOnGithub 3",
    ]);
    assert.deepEqual(figures[1].notes, ["overviewInProjects 2"]);
    assert.deepEqual(figures[2].notes, ["1 high, 1 low", "overviewInTriage 4"]);
    assert.deepEqual(figures[4].notes, [
      "Go 2",
      "C 1",
      "overviewMoreLanguagesOne 1",
    ]);
  });

  it("leaves the advisories out when there are none", () => {
    const figures = contributionsOverview(
      { ...input, advisories: { published: 0, pending: 0, severities: [] } },
      t,
      String,
    );
    assert.ok(figures.every(({ section }) => section !== "advisories"));
  });

  it("uses the singular label for one published advisory", () => {
    const figures = contributionsOverview(
      {
        ...input,
        advisories: { published: 1, pending: 0, severities: [] },
      },
      t,
      String,
    );
    const advisories = figures.find((f) => f.section === "advisories");
    assert.equal(advisories.label, "overviewAdvisoriesOne");
    assert.deepEqual(advisories.notes, []);
  });
});
