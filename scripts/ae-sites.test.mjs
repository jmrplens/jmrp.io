/* cspell:ignore jmrp */
/**
 * Unit tests for the edge sites ae-to-influx.mjs ingests: which Cloudflare
 * account each dataset lives in, and the per-site window, so one site whose
 * query fails cannot stall the others.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BEACON_COLUMNS,
  collectSites,
  DEFAULT_ACCOUNT,
  EDGE_SITES,
  firstRowPending,
  KLEIDOS_ACCOUNT,
  nextState,
  siteWindow,
  ZONE_SOURCES,
} from "./ae-sites.mjs";

test("every site names its account; phonometry.dev reads its own", () => {
  for (const site of EDGE_SITES) {
    assert.match(site.account, /^[0-9a-f]{32}$/u, site.site);
  }
  const jmrp = EDGE_SITES.filter((s) => s.account === DEFAULT_ACCOUNT);
  assert.deepEqual(
    jmrp.map((s) => s.site),
    ["jmrp", "mcp", "docs"],
  );
  const dev = EDGE_SITES.find((s) => s.site === "phonometry-dev");
  assert.deepEqual(dev, {
    dataset: "phonometry_dev_requests",
    site: "phonometry-dev",
    host: "phonometry.dev",
    account: "4dbfb3b955a0c856bfe066f2a6061dd5",
    ingestAll: true,
    beacon: true,
    awaitsFirstRow: true,
  });
});

test("kleidos.dev and api.kleidos.dev read their beacon datasets in the Kleidos account", () => {
  assert.equal(KLEIDOS_ACCOUNT, "2f9553317101da9ffc30c2df87ee808c");
  const kleidos = EDGE_SITES.filter((s) => s.account === KLEIDOS_ACCOUNT);
  assert.deepEqual(kleidos, [
    {
      dataset: "kleidos_dev_visits",
      recordsClientIp: false,
      site: "kleidos-dev",
      host: "kleidos.dev",
      account: KLEIDOS_ACCOUNT,
      ingestAll: true,
      beacon: true,
      awaitsFirstRow: true,
    },
    {
      dataset: "api_kleidos_dev_visits",
      recordsClientIp: false,
      site: "api-kleidos-dev",
      host: "api.kleidos.dev",
      account: KLEIDOS_ACCOUNT,
      ingestAll: true,
      beacon: true,
      awaitsFirstRow: true,
    },
  ]);
});

test("each Kleidos host reads its agent files from the shared zone, never its pages", () => {
  const sources = ZONE_SOURCES.filter((s) => s.host.endsWith("kleidos.dev"));
  assert.deepEqual(
    sources.map((s) => [s.dataset, s.site, s.host, s.zone]),
    [
      [
        "zone:kleidos.dev",
        "kleidos-dev",
        "kleidos.dev",
        "3e55b1a9cefd36fa19d673963df0bac6",
      ],
      [
        "zone:api.kleidos.dev",
        "api-kleidos-dev",
        "api.kleidos.dev",
        "3e55b1a9cefd36fa19d673963df0bac6",
      ],
    ],
  );
  for (const source of sources) {
    // The identity matches the Worker site of the same host.
    const site = EDGE_SITES.find((s) => s.host === source.host);
    assert.equal(source.site, site.site);
    // No Kleidos Worker ever logged these files: nothing to ask it.
    assert.equal(source.worker, undefined);
    assert.equal(source.groups.length, 1);
    const [{ patterns, workerVerdicts }] = source.groups;
    assert.equal(workerVerdicts, undefined);
    for (const p of ["%.md", "%/llms%.txt", "/robots.txt", "/.well-known/%"]) {
      assert.ok(patterns.includes(p), `${source.host}: ${p}`);
    }
    // A page is the beacon's row; a pattern that reads pages would count
    // a browser's view twice.
    for (const p of patterns) {
      assert.doesNotMatch(p, /^%$|\/$|^\/%$/u, `${source.host}: ${p}`);
    }
  }
});

test("a site's window starts where it last ended, or at the shared end", () => {
  const state = { lastEnd: 1000, sites: { docs_edge_requests: 700 } };
  const docs = EDGE_SITES.find((s) => s.site === "docs");
  const dev = EDGE_SITES.find((s) => s.site === "phonometry-dev");
  assert.deepEqual(siteWindow(state, docs, 1300, 86_400), [700, 1300]);
  assert.deepEqual(siteWindow(state, dev, 1300, 86_400), [1000, 1300]);
});

test("a window is capped to the longest backfill and empty when not ready", () => {
  const site = EDGE_SITES[0];
  assert.deepEqual(
    siteWindow({ lastEnd: 0 }, site, 200_000, 86_400),
    [113_600, 200_000],
  );
  assert.equal(siteWindow({ lastEnd: 500 }, site, 500, 86_400), null);
  assert.deepEqual(siteWindow(null, site, 1300, 600), [700, 1300]);
});

test("a failed site keeps its end; the others move on", () => {
  const before = { lastEnd: 1000, sites: {} };
  const after = nextState(before, 1300, {
    jmrp_edge_requests: true,
    mcp_edge_requests: true,
    docs_edge_requests: true,
    phonometry_dev_requests: false,
  });
  assert.deepEqual(after, {
    lastEnd: 1300,
    sites: {
      jmrp_edge_requests: 1300,
      mcp_edge_requests: 1300,
      docs_edge_requests: 1300,
      phonometry_dev_requests: 1000,
      kleidos_dev_visits: 1000,
      api_kleidos_dev_visits: 1000,
      // A zone source keeps an end of its own, like a site (ZONE_SOURCES).
      "zone:phonometry.dev": 1000,
      "zone:kleidos.dev": 1000,
      "zone:api.kleidos.dev": 1000,
    },
    answered: [],
  });
});

test("a site that fails on the first run keeps the start it tried", () => {
  const after = nextState(
    null,
    1300,
    { jmrp_edge_requests: true },
    {
      mcp_edge_requests: 700,
    },
  );
  assert.equal(after.sites.jmrp_edge_requests, 1300);
  assert.equal(after.sites.mcp_edge_requests, 700);
});

test("the beacon columns follow the phonometry.dev Worker's doubles 10 to 15", () => {
  assert.equal(
    BEACON_COLUMNS,
    "double10 AS load_ms, double11 AS screen_w, double12 AS screen_h, double13 AS viewport_w, double14 AS viewport_h, double15 AS dpr",
  );
});

const DEV = EDGE_SITES.find((s) => s.site === "phonometry-dev");
const DOCS = EDGE_SITES.find((s) => s.site === "docs");

test("before its first row the new dataset's two answers are an empty window", () => {
  assert.equal(firstRowPending(DEV, null, "AE 403: Authorization error"), true);
  assert.equal(
    firstRowPending(
      DEV,
      { lastEnd: 1 },
      "AE 422: unable to find type of column: timestamp",
    ),
    true,
  );
});

test("once the dataset has answered, or for any other site or error, a failure counts", () => {
  const answered = { answered: ["phonometry_dev_requests"] };
  assert.equal(
    firstRowPending(DEV, answered, "AE 403: Authorization error"),
    false,
  );
  assert.equal(
    firstRowPending(DOCS, null, "AE 403: Authorization error"),
    false,
  );
  assert.equal(firstRowPending(DEV, null, "AE 500: internal error"), false);
  assert.equal(firstRowPending(DEV, null, "fetch failed"), false);
});

test("the state keeps every dataset that has answered", () => {
  const first = nextState(
    null,
    1300,
    { jmrp_edge_requests: true, phonometry_dev_requests: false },
    {},
    { jmrp_edge_requests: true, phonometry_dev_requests: false },
  );
  assert.deepEqual(first.answered, ["jmrp_edge_requests"]);
  const second = nextState(
    first,
    1600,
    { phonometry_dev_requests: true },
    {},
    { phonometry_dev_requests: true },
  );
  assert.deepEqual(second.answered, [
    "jmrp_edge_requests",
    "phonometry_dev_requests",
  ]);
});

test("collectSites keeps what the sites that answered returned when one rejects", async () => {
  const { lines, failed } = await collectSites(EDGE_SITES, async (site) => {
    if (site.site === "phonometry-dev") {
      throw new Error("AE 403: Authorization error");
    }
    return [`row ${site.site}`];
  });
  assert.deepEqual(lines, [
    "row jmrp",
    "row mcp",
    "row docs",
    "row kleidos-dev",
    "row api-kleidos-dev",
  ]);
  assert.deepEqual(
    failed.map(({ site, error }) => [site.site, error.message]),
    [["phonometry-dev", "AE 403: Authorization error"]],
  );
});
