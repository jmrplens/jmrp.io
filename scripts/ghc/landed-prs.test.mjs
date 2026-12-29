/**
 * Unit tests for the detection of pull requests a project landed itself.
 *
 * @module
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { commitHashesIn, loadLandedPrs } from "./landed-prs.mjs";

const SHA = "59c4c5126a792f2b7aa6417d820b00b54864b012";
const REPO = "espressif/esp-nimble";
const NOW = Date.parse("2026-12-29T10:00:00Z");

let dir;
let filePath;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "landed-"));
  filePath = path.join(dir, "landed.json");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A search result for one closed pull request. */
function candidate(number, updated = "2026-12-29T04:54:05Z") {
  return {
    repository_url: `https://api.github.com/repos/${REPO}`,
    number,
    comments: 1,
    updated_at: updated,
  };
}

/** A GitHub that landed #138 as SHA, with parts of it overridden. */
function github(overrides = {}) {
  const answers = {
    search: { incomplete_results: false, items: [candidate(138)] },
    comments: [
      {
        author_association: "COLLABORATOR",
        user: { login: "maintainer", type: "User" },
        body: `Changes merged via ${SHA}`,
      },
    ],
    commit: { sha: SHA, author: { login: "jmrplens" } },
    pull: {
      base: {
        ref: "nimble-1.6.0-idf",
        repo: { default_branch: "nimble-1.10.0-idf" },
      },
    },
    compare: { "nimble-1.6.0-idf": "behind", "nimble-1.10.0-idf": "diverged" },
    commitPulls: [],
    ...overrides,
  };
  const calls = [];
  const fetchImpl = async (url) => {
    const p = url.replace("https://api.github.com", "");
    calls.push(p);
    let body;
    if (p.startsWith("/search/")) body = answers.search;
    else if (p.includes("/comments?")) body = answers.comments;
    else if (p.endsWith("/pulls")) body = answers.commitPulls;
    else if (p.includes("/commits/")) body = answers.commit;
    else if (p.includes("/compare/")) {
      const branch = p.split("/compare/", 2)[1].split("...", 1)[0];
      body = { status: answers.compare[branch] };
    } else body = answers.pull;
    return body === null || body === undefined
      ? new Response("{}", { status: 404 })
      : Response.json(body);
  };
  return { calls, fetchImpl };
}

/** Loads with a quiet warning sink. */
function load(fetchImpl, nowMs = NOW, warnings = []) {
  return loadLandedPrs({
    filePath,
    fetchImpl,
    nowMs,
    warn: (line) => {
      warnings.push(line);
    },
  });
}

describe("commitHashesIn", () => {
  it("finds full and short hashes, once each, and in links", () => {
    assert.deepEqual(
      commitHashesIn(
        `via ${SHA}, see https://github.com/o/r/commit/e391dba and ${SHA}`,
      ),
      [SHA, "e391dba"],
    );
  });
  it("ignores numbers and words", () => {
    assert.deepEqual(commitHashesIn("run 51827117956 was defaced"), []);
  });
});

describe("loadLandedPrs", () => {
  it("finds a pull request the project landed and closed", async () => {
    assert.deepEqual(
      [...(await load(github().fetchImpl))],
      [[`${REPO}#138`, SHA]],
    );
  });

  const refusals = {
    "the commit is somebody else's": {
      commit: { sha: SHA, author: { login: "somebody" } },
    },
    "the commit is in no branch of the project": {
      compare: { "nimble-1.6.0-idf": "ahead", "nimble-1.10.0-idf": "diverged" },
    },
    "the hash is not a commit of the repository": { commit: null },
    "the commit came in through another merged pull request": {
      commitPulls: [{ number: 120, merged_at: "2026-12-01T00:00:00Z" }],
    },
    "nobody with write access says so": {
      comments: [
        {
          author_association: "NONE",
          user: { login: "someone", type: "User" },
          body: `Merged as ${SHA}`,
        },
      ],
    },
    "only the author says so": {
      comments: [
        {
          author_association: "COLLABORATOR",
          user: { login: "jmrplens", type: "User" },
          body: `Merged as ${SHA}`,
        },
      ],
    },
  };
  for (const [reason, overrides] of Object.entries(refusals)) {
    it(`does not count it when ${reason}`, async () => {
      assert.equal((await load(github(overrides).fetchImpl)).size, 0);
    });
  }

  it("counts one commit for one pull request only", async () => {
    const gh = github({
      search: {
        incomplete_results: false,
        items: [candidate(138), candidate(134)],
      },
    });
    assert.deepEqual([...(await load(gh.fetchImpl)).keys()], [`${REPO}#138`]);
  });

  it("asks nothing within the hour, then only searches", async () => {
    await load(github().fetchImpl);
    const soon = github();
    assert.equal((await load(soon.fetchImpl, NOW + 600_000)).size, 1);
    assert.equal(soon.calls.length, 0);
    const later = github();
    assert.equal((await load(later.fetchImpl, NOW + 3_600_000)).size, 1);
    assert.equal(later.calls.length, 1);
  });

  it("drops a pull request that is no longer closed and unmerged", async () => {
    await load(github().fetchImpl);
    const gh = github({ search: { incomplete_results: false, items: [] } });
    assert.equal((await load(gh.fetchImpl, NOW + 3_600_000)).size, 0);
  });

  it("keeps the last verdicts when GitHub does not answer", async () => {
    await load(github().fetchImpl);
    const warnings = [];
    const down = async () => new Response("", { status: 503 });
    assert.equal((await load(down, NOW + 3_600_000, warnings)).size, 1);
    assert.equal(warnings.length, 1);
  });

  it("answers even when the file cannot be written", async () => {
    filePath = path.join(dir, "file", "landed.json");
    fs.writeFileSync(path.join(dir, "file"), "");
    const warnings = [];
    assert.equal((await load(github().fetchImpl, NOW, warnings)).size, 1);
    assert.equal(warnings.length, 1);
  });
});
