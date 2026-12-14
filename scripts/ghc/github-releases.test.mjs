/**
 * Guards the GitHub fallback of the /projects release lines: it must pick
 * the release the InfluxDB query would, and reject rather than return a
 * short list when GitHub does not answer for a repository.
 *
 * @module
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { fetchLatestReleases } from "./github-releases.mjs";

const NOW = Date.parse("2026-12-13T12:00:00Z");

/** One release as the GitHub API returns it. */
const release = (tag_name, published_at, extra = {}) => ({
  tag_name,
  published_at,
  draft: false,
  prerelease: false,
  ...extra,
});

/** A `fetch` that answers with one body for each repository. */
function fakeFetch(bodies, status = 200) {
  return async (url) => {
    const repo = /\/repos\/jmrplens\/([^/]+)\/releases/.exec(url)[1];
    return Response.json(bodies[repo], { status });
  };
}

test("fetchLatestReleases picks the newest stable release of each repository", async () => {
  const rows = await fetchLatestReleases(["phonometry", "mikroscope"], {
    nowMs: NOW,
    fetchImpl: fakeFetch({
      phonometry: [
        release("v5.0.0", null, { draft: true }),
        release("v5.0.0rc1", "2026-12-13T09:00:00Z", { prerelease: true }),
        release("v4.0.1", "2026-11-20T09:00:00Z"),
        release("v4.1.0", "2026-12-12T09:00:00Z"),
      ],
      mikroscope: [],
    }),
  });
  assert.deepEqual(rows, [
    {
      repo: "phonometry",
      tag: "v4.1.0",
      publishedAt: "2026-12-12T09:00:00.000Z",
      ageDays: 1,
    },
  ]);
});

test("fetchLatestReleases rejects on an HTTP error or a body that is no list", async () => {
  await assert.rejects(
    fetchLatestReleases(["phonometry"], {
      fetchImpl: fakeFetch({ phonometry: { message: "rate limit" } }, 403),
    }),
    /GitHub phonometry releases: 403/,
  );
  await assert.rejects(
    fetchLatestReleases(["phonometry"], {
      fetchImpl: fakeFetch({ phonometry: { message: "odd" } }),
    }),
    /not a list/,
  );
});

test("fetchLatestReleases reads on past a full page of prereleases", async () => {
  const pages = [];
  const prereleases = Array.from({ length: 100 }, (_, i) =>
    release(`v5.0.0rc${i}`, "2026-12-13T09:00:00Z", { prerelease: true }),
  );
  const rows = await fetchLatestReleases(["phonometry"], {
    nowMs: NOW,
    fetchImpl: async (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      pages.push(page);
      return Response.json(
        page === 1 ? prereleases : [release("v4.1.0", "2026-12-12T09:00:00Z")],
      );
    },
  });
  assert.deepEqual(pages, [1, 2]);
  assert.equal(rows[0].tag, "v4.1.0");
});

test("fetchLatestReleases stops at the first short page", async () => {
  let calls = 0;
  const rows = await fetchLatestReleases(["phonometry"], {
    nowMs: NOW,
    fetchImpl: async () => {
      calls += 1;
      return Response.json([release("v1", null, { draft: true })]);
    },
  });
  assert.equal(calls, 1);
  assert.deepEqual(rows, []);
});

test("fetchLatestReleases rejects when every page it may read is full of prereleases", async () => {
  const prereleases = Array.from({ length: 100 }, (_, i) =>
    release(`v5.0.0rc${i}`, "2026-12-13T09:00:00Z", { prerelease: true }),
  );
  let calls = 0;
  await assert.rejects(
    fetchLatestReleases(["phonometry"], {
      nowMs: NOW,
      fetchImpl: async () => {
        calls += 1;
        return Response.json(prereleases);
      },
    }),
    /no stable release in the first 500/,
  );
  assert.equal(calls, 5);
});
