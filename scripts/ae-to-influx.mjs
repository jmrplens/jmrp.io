/* cspell:ignore otros vacio referers geoip starlark undercounts */
/**
 * Cloudflare Analytics Engine → InfluxDB 3 ingestion.
 *
 * Pulls the edge worker's per-request registry (`jmrp_edge_requests`, written
 * by workers/edge-nonce/worker.js on every request) and lands it in the
 * monitoring stack's InfluxDB 3 so Grafana can chart the EDGE side of jmrp.io
 * next to the nginx origin dashboards. This replaces the paid Cloudflare
 * Grafana plugin: the data is already ours, no zone-analytics API involved.
 *
 * ── Why a stateful window and not a telegraf input ─────────────────────────
 * Analytics Engine ingests with a few minutes of lag, and its SQL API can
 * only be polled. A stateless poller (telegraf `inputs.http`) re-reads
 * overlapping windows and either double-counts or misses the lagging tail.
 * This script keeps the END of the last ingested window in a state file and
 * always queries the exact adjacent window, capped at now-6min so the lag has
 * settled. Re-runs are idempotent: same window → same points → InfluxDB
 * overwrites identical series+timestamp.
 *
 * ── Cardinality control ────────────────────────────────────────────────────
 * Scanner junk would explode a per-path tag. Only the classes with bounded,
 * meaningful paths keep them (md-twin, llms-txt, pdf, feed-xml); `page` keeps
 * the top 20 per window and folds the rest into "(otros)"; `asset`/`other`
 * are counted but never tagged by path.
 *
 * Measurements (database `cloudflare`, 5-minute buckets):
 * - cf_requests,class=,ua=      n=<sum>
 * - cf_countries,country=       n=<sum>
 * - cf_paths,class=,path=       n=<sum>
 * Worker v2 rows (blob11 = status marks them) additionally feed:
 * - cf_agents,agent=            n         (named AI crawlers, bots, browsers)
 * - cf_status,class=,status=,cache=  n    (edge verdicts: HIT/MISS/redirects)
 * - cf_geo,country=,city=       n,lat,lon (Cloudflare's own geolocation)
 * - cf_referers,ref=            n         (external referer hosts)
 * - cf_proto,proto=,tls=        n
 *
 * ── Edge-served requests into the nginx measurement (2026-09-05) ────────
 * The origin only ever sees about a third of the traffic; the rest is served
 * from the edge cache and never reaches nginx or its logs. So the "Nginx
 * (InfluxDB3)" dashboard, which counts rows of `nginx_access`, undercounts.
 * For every request the worker answered WITHOUT the origin (cache verdict
 * HIT, or a redirect the worker minted itself), this script writes one row
 * per request into database `nginx`, measurement `nginx_access`, with the
 * same tag names Telegraf produces from the access log plus `source=edge`
 * (Telegraf tags its own rows `source=nginx`). Requests the origin DID see
 * (MISS, EXPIRED, REVALIDATED, bypass, passthrough) are already in the log
 * and are deliberately skipped, so origin + edge rows add up to the real
 * total with nothing counted twice.
 *
 * Since 2026-09-05 the worker records the visitor's address (cf-connecting-ip,
 * blob16), so `client_ip` is that address; only rows written before then, which
 * have no blob16, fall back to the literal `cf-edge`. `verb` is the recorded
 * method (blob14), GET when a row has none, and `resp_bytes` is the response's
 * Content-Length (double5), 0 when the edge did not know it (the field exists
 * because the dashboards count rows with count(resp_bytes)). What the edge does
 * not know is filled honestly: `resp_content_type` is
 * derived from the request class only where it is certain (page, md-twin,
 * llms-txt, feed-xml). `agent` and `ua_class` carry the named crawler or
 * browser family, not a full User-Agent string. `site`, `request_clean` and
 * `ua_class` mirror what the Telegraf starlark processor derives for nginx
 * rows (one dataset per edge worker, see EDGE_SITES in ae-sites.mjs: jmrp.io,
 * mcp.jmrp.io since 2026-09-05, docs.jmrp.io, phonometry.dev from its own
 * Cloudflare account since 2026-11-18, and kleidos.dev and api.kleidos.dev
 * from the Kleidos account since 2026-11-29); `edge=1`, `ssl_protocol` and the GeoIP coordinates come from the
 * worker's own record. `trusted` and `lang` do not exist on edge rows. Since
 * 2026-11-04 they also carry Cloudflare's location in the same cf_* columns
 * Telegraf writes; scripts/ae-edge-row.mjs builds the row and explains them.
 *
 * ── Requests no Worker logs (2026-11-21) ──────────────────────────────────
 * phonometry.dev serves every file as a static asset and runs its Worker for
 * the beacon alone, so the files agents read (Markdown copies, llms files,
 * sitemaps, robots.txt, /.well-known/) leave no Analytics Engine row. They are
 * read from the zone's own HTTP analytics instead (ZONE_SOURCES in
 * ae-sites.mjs, ae-zone-rows.mjs) and land in nginx_access with
 * `edge_cache=zone`: address, User-Agent, path, query, network, country,
 * status, protocol, TLS and ray id, but no referrer, which the Free plan does
 * not give. Each source keeps its own window end in the state file.
 * kleidos.dev and api.kleidos.dev (since 2026-11-29) are read the same way.
 *
 * ── Backfill ──────────────────────────────────────────────────────────────
 * `node scripts/ae-to-influx.mjs --backfill-from 2026-08-26T17:00:00Z
 * [--backfill-to <iso>]` replays the edge-served rows (nginx_access only)
 * hour by hour from that instant up to the end recorded in the state file,
 * without touching the state. The zone sources only read the last 31 days,
 * all the zone keeps on the Free plan (ZONE_RETENTION_S, ae-zone-rows.mjs),
 * measured as each window runs; the run says once where they start.
 * Timestamps are deterministic, so replaying a window rewrites the same
 * points. That only holds for rows written with the current set of tags: a
 * replay from before 2026-11-04 adds the cf_* tags, which makes new points
 * beside the old ones and counts those requests twice.
 *
 * Runs from a systemd timer every 5 minutes. Manual: `node scripts/ae-to-influx.mjs`.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { edgeRow } from "./ae-edge-row.mjs";
import {
  BEACON_COLUMNS,
  collectSites,
  DEFAULT_ACCOUNT,
  EDGE_SITES,
  firstRowPending,
  nextState,
  siteWindow,
  ZONE_SOURCES,
} from "./ae-sites.mjs";
import {
  collectZone,
  epochSecondsNow,
  zoneBackfillCutter,
  zoneBackfillNotice,
} from "./ae-zone-rows.mjs";
import { runWithConcurrency } from "./utils/concurrency.mjs";

try {
  process.loadEnvFile(new URL("../.env", import.meta.url).pathname);
} catch {
  // Shell env is fine.
}
const { PRIVATE_CF_API_TOKEN, PRIVATE_CF_EMAIL, INFLUX3_URL, INFLUX3_TOKEN } =
  process.env;
const DB = "cloudflare";
const NGINX_DB = "nginx";
/** Cache verdicts the origin never saw: the request ended at the edge. */
const EDGE_ONLY_VERDICTS = [
  "HIT",
  "markdown-negotiation",
  "rss-human-redirect",
];
const STATE_DIR = "/var/lib/ae-influx";
const STATE_FILE = path.join(STATE_DIR, "state.json");
const BUCKET_S = 300; // 5-minute buckets
const LAG_S = 360; // do not read the last 6 minutes (ingestion lag)
const MAX_WINDOW_S = 24 * 3600; // first run / long outage backfill cap

/**
 * Runs one SQL query against the Analytics Engine SQL API of an account
 * (a dataset lives in the account whose Worker writes it; ae-sites.mjs).
 *
 * @param {string} sql - The query, without FORMAT.
 * @param {string} [account] - The account id; the jmrp.io account by default.
 * @returns {Promise<object[]>} The rows.
 */
async function aeQuery(sql, account = DEFAULT_ACCOUNT) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`,
    {
      method: "POST",
      headers: {
        "X-Auth-Email": PRIVATE_CF_EMAIL,
        "X-Auth-Key": PRIVATE_CF_API_TOKEN,
      },
      body: `${sql} FORMAT JSONEachRow`,
    },
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`AE ${res.status}: ${text.slice(0, 140)}`);
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const row = JSON.parse(l);
      if ("n" in row) row.n = Number(row.n); // JSONEachRow stringifies numbers
      return row;
    });
}

/** Escapes a line-protocol tag value. */
const tag = (s) =>
  String(s || "(vacio)")
    .replaceAll(/[ ,=\\]/gu, "_")
    .slice(0, 120);

/** Groups AE rows by their time bucket (`t`). */
function groupByBucket(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.t)) map.set(r.t, []);
    map.get(r.t).push(r);
  }
  return map;
}

/**
 * Per-path series, with the long tail of page paths folded into one bucket.
 *
 * Only `page` is capped: the other classes are small closed sets, while page
 * paths are unbounded and would otherwise create a new InfluxDB series for
 * every URL a scanner invents.
 *
 * @param {object[]} paths - Rows of {t, c, p, n}.
 * @returns {string[]} Line-protocol lines.
 */
function pathLines(paths) {
  const byBucket = new Map();
  for (const r of paths) {
    const key = `${r.t}|${r.c}`;
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key).push(r);
  }
  const out = [];
  for (const [key, rows] of byBucket) {
    const [t, c] = key.split("|", 2);
    rows.sort((a, b) => b.n - a.n);
    const capped = c === "page";
    for (const r of capped ? rows.slice(0, 20) : rows) {
      out.push(`cf_paths,class=${tag(c)},path=${tag(r.p)} n=${r.n}i ${t}`);
    }
    const restSum = capped ? rows.slice(20).reduce((a, r) => a + r.n, 0) : 0;
    if (restSum > 0) {
      out.push(`cf_paths,class=${tag(c)},path=(otros) n=${restSum}i ${t}`);
    }
  }
  return out;
}

/**
 * City-level series, top 30 cities per bucket.
 *
 * @param {object[]} geo - Rows of {t, cc, city, lat, lon, n}.
 * @returns {string[]} Line-protocol lines.
 */
function geoLines(geo) {
  const out = [];
  for (const [t, rows] of groupByBucket(geo)) {
    for (const r of rows.slice(0, 30)) {
      out.push(
        `cf_geo,country=${tag(r.cc)},city=${tag(r.city)} n=${r.n}i,lat=${Number(r.lat)},lon=${Number(r.lon)} ${t}`,
      );
    }
  }
  return out;
}

/**
 * Referer series, top 15 per bucket with the tail summed into one entry.
 *
 * @param {object[]} referers - Rows of {t, ref, n}.
 * @returns {string[]} Line-protocol lines.
 */
function refererLines(referers) {
  const out = [];
  for (const [t, rows] of groupByBucket(referers)) {
    for (const r of rows.slice(0, 15)) {
      out.push(`cf_referers,ref=${tag(r.ref)} n=${r.n}i ${t}`);
    }
    const rest = rows.slice(15).reduce((a, r) => a + r.n, 0);
    if (rest > 0) out.push(`cf_referers,ref=(otros) n=${rest}i ${t}`);
  }
  return out;
}

/** Builds the line-protocol payload for one closed window. */
async function collectWindow(fromS, toS) {
  const W = `WHERE timestamp >= toDateTime(${fromS}) AND timestamp < toDateTime(${toS})`;
  const B = `toUnixTimestamp(toStartOfInterval(timestamp, INTERVAL '5' MINUTE)) AS t`;
  const lines = [];

  const classes = await aeQuery(
    `SELECT ${B}, index1 AS c, blob2 AS ua, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${W} GROUP BY t, c, ua`,
  );
  for (const r of classes) {
    lines.push(
      `cf_requests,class=${tag(r.c)},ua=${tag(r.ua)} n=${r.n}i ${r.t}`,
    );
  }

  const countries = await aeQuery(
    `SELECT ${B}, blob3 AS cc, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${W} GROUP BY t, cc`,
  );
  for (const r of countries) {
    lines.push(`cf_countries,country=${tag(r.cc)} n=${r.n}i ${r.t}`);
  }

  const paths = await aeQuery(
    `SELECT ${B}, index1 AS c, blob1 AS p, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${W} AND index1 IN ('page','md-twin','llms-txt','pdf','feed-xml') GROUP BY t, c, p`,
  );
  lines.push(...pathLines(paths));
  // ── Worker v2 dimensions (blob11 = final status marks the new rows) ──────
  const V2 = `${W} AND blob11 != ''`;

  const agents = await aeQuery(
    `SELECT ${B}, blob4 AS a, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${V2} GROUP BY t, a`,
  );
  for (const r of agents) {
    lines.push(`cf_agents,agent=${tag(r.a)} n=${r.n}i ${r.t}`);
  }

  const statuses = await aeQuery(
    `SELECT ${B}, index1 AS c, blob11 AS st, blob12 AS cache, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${V2} GROUP BY t, c, st, cache`,
  );
  for (const r of statuses) {
    lines.push(
      `cf_status,class=${tag(r.c)},status=${tag(r.st)},cache=${tag(r.cache)} n=${r.n}i ${r.t}`,
    );
  }

  // Geolocation: city-level with Cloudflare's own coordinates. Top 30 cities
  // per bucket; the tail folds into the country with no city to keep the
  // series set bounded.
  const geo = await aeQuery(
    `SELECT ${B}, blob3 AS cc, blob7 AS city, AVG(double1) AS lat, AVG(double2) AS lon, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${V2} AND double1 != 0 GROUP BY t, cc, city ORDER BY n DESC`,
  );
  lines.push(...geoLines(geo));

  const referers = await aeQuery(
    `SELECT ${B}, blob5 AS ref, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${V2} AND blob5 != '' GROUP BY t, ref ORDER BY n DESC`,
  );
  lines.push(...refererLines(referers));

  const proto = await aeQuery(
    `SELECT ${B}, blob9 AS pr, blob10 AS tls, SUM(_sample_interval) AS n FROM jmrp_edge_requests ${V2} GROUP BY t, pr, tls`,
  );
  for (const r of proto) {
    lines.push(
      `cf_proto,proto=${tag(r.pr)},tls=${tag(r.tls)} n=${r.n}i ${r.t}`,
    );
  }

  return lines;
}

/**
 * One `nginx_access` row per edge-served request in the window.
 *
 * Rows are sorted deterministically and spread over the nanoseconds of their
 * second, so identical requests in the same second become distinct points
 * and a re-run of the same window rewrites the same points instead of
 * adding new ones.
 *
 * @param {number} fromS - Window start (unix seconds, inclusive).
 * @param {number} toS - Window end (unix seconds, exclusive).
 * @returns {Promise<string[]>} Line-protocol lines for database `nginx`.
 */
async function collectEdgeServed(fromS, toS, site = EDGE_SITES[0]) {
  // A site whose origin keeps no log (ingestAll) contributes every request;
  // the others only what the origin never saw, so nothing is counted twice.
  const verdicts = EDGE_ONLY_VERDICTS.map((v) => "'" + v + "'").join(", ");
  const verdictFilter = site.ingestAll ? "" : ` AND blob12 IN (${verdicts})`;
  const beacon = site.beacon ? `, ${BEACON_COLUMNS}` : "";
  const rows = await aeQuery(
    `SELECT toUnixTimestamp(timestamp) AS ts, index1 AS c, blob1 AS p, blob2 AS ua, blob3 AS cc, blob4 AS a, blob5 AS ref, blob6 AS colo, blob7 AS city, blob8 AS asn_org, blob9 AS proto, blob10 AS tls, blob11 AS st, blob12 AS cache, blob13 AS accept, blob14 AS method, blob15 AS ua_full, blob16 AS ip, blob17 AS lang, blob18 AS referer_full, blob19 AS qs, blob20 AS misc, double1 AS lat, double2 AS lon, double3 AS asn, double4 AS rtt, double5 AS contentLength, double6 AS age, double7 AS edge_ms, double9 AS tms${beacon}, _sample_interval AS n FROM ${site.dataset} WHERE timestamp >= toDateTime(${fromS}) AND timestamp < toDateTime(${toS}) AND blob11 != ''${verdictFilter}`,
    site.account,
  );
  const key = (r) =>
    [
      r.tms,
      r.ts,
      r.p,
      r.ip,
      r.a,
      r.cc,
      r.city,
      r.asn_org,
      r.st,
      r.cache,
      r.proto,
      r.ref,
    ].join("\u{1}");
  rows.sort((x, y) => key(x).localeCompare(key(y)));
  const perSecond = new Map();
  const lines = [];
  for (const r of rows) {
    const ts = Number(r.ts);
    const weight = Math.max(1, Number(r.n) || 1);
    for (let i = 0; i < weight; i += 1) {
      const seq = (perSecond.get(ts) || 0) + 1;
      perSecond.set(ts, seq);
      const { tags, fields } = edgeRow(r, site);
      // Nanosecond timestamp. With the worker's own millisecond clock (double
      // 9, from 2026-09-05 evening) the point sits at that millisecond plus a
      // per-millisecond sequence; older rows only have the AE second.
      const tms = Number(r.tms);
      let nanos;
      if (tms > 0) {
        const msKey = `ms:${tms}`;
        const seqMs = (perSecond.get(msKey) || 0) + 1;
        perSecond.set(msKey, seqMs);
        nanos = `${Math.trunc(tms)}${String(seqMs).padStart(6, "0")}`;
      } else {
        nanos = `${ts}${String(seq).padStart(9, "0")}`;
      }
      lines.push(`nginx_access,${tags.join(",")} ${fields.join(",")} ${nanos}`);
    }
  }
  return lines;
}

/**
 * Runs one GraphQL query against Cloudflare's analytics API.
 *
 * @param {string} body - The request body (ae-zone-rows.mjs builds it).
 * @returns {Promise<object>} The `data` of the answer.
 */
async function graphql(body) {
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Auth-Email": PRIVATE_CF_EMAIL,
      "X-Auth-Key": PRIVATE_CF_API_TOKEN,
    },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`GraphQL ${res.status}: ${text.slice(0, 140)}`);
  const answer = JSON.parse(text);
  if (answer.errors?.length) {
    throw new Error(
      `GraphQL: ${String(answer.errors[0].message).slice(0, 140)}`,
    );
  }
  return answer.data;
}

/** The queries collectZone (ae-zone-rows.mjs) runs, the real ones. */
const ZONE_QUERY = Object.freeze({ aeQuery, graphql });

/** Writes line protocol to InfluxDB 3 (v2-compatible endpoint). */
async function influxWrite(lines, db = DB, precision = "s") {
  if (lines.length === 0) return;
  const res = await fetch(
    `${INFLUX3_URL}/api/v2/write?org=default&bucket=${db}&precision=${precision}`,
    {
      method: "POST",
      headers: { Authorization: `Token ${INFLUX3_TOKEN}` },
      body: lines.join("\n"),
    },
  );
  if (!res.ok) {
    throw new Error(
      `influx ${res.status}: ${(await res.text()).slice(0, 140)}`,
    );
  }
}

/** Replays edge-served rows for [fromS, toS) in one-hour windows. */
async function backfill(fromS, toS) {
  const HOUR = 3600;
  let state = null;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    // No state yet: a site's failure counts unless it waits for its first row.
  }
  const failedSites = new Set();
  const windows = [];
  for (let a = fromS; a < toS; a += HOUR) {
    windows.push([a, Math.min(a + HOUR, toS)]);
  }
  // The zone keeps 31 days: an older window would only be refused and fail
  // the run, so the zone sources skip it, said once here and not per window.
  // The edge itself is measured again as each window runs (zoneBackfillCutter).
  const notice = zoneBackfillNotice(
    ZONE_SOURCES.map((s) => s.dataset),
    fromS,
    toS,
    epochSecondsNow(),
  );
  if (notice) console.warn(`[ae-influx] ${notice}`);
  const zoneCut = zoneBackfillCutter();
  // One window at a time: a backfill can span days of hourly windows, and
  // each is a set of Analytics Engine queries plus an InfluxDB write.
  const counts = await runWithConcurrency(
    windows.map(
      ([a, b]) =>
        () =>
          backfillWindow(a, b, state, failedSites, zoneCut),
    ),
    1,
  );
  const total = counts.reduce((sum, n) => sum + n, 0);
  console.log(`[ae-influx] backfill done: ${total} edge-served rows`);
  if (failedSites.size > 0) {
    console.error(
      `[ae-influx] backfill incomplete for ${[...failedSites].join(", ")}`,
    );
    process.exitCode = 1;
  }
}

/**
 * Collects every site's edge-served rows for [a, b), each site on its own
 * (collectSites), writes the rows of the sites that answered and logs each
 * site that failed.
 *
 * @param {number} a - Window start, epoch seconds.
 * @param {number} b - Window end, epoch seconds.
 * @param {object | null} state - The state file, for firstRowPending.
 * @param {Set<string>} failedSites - Gains each site whose query failed for real.
 * @param {(fromS: number, toS: number) => [number, number] | null} zoneCut - What the zone keeps of [a, b) now (zoneBackfillCutter).
 * @returns {Promise<number>} How many rows were written.
 */
async function backfillWindow(a, b, state, failedSites, zoneCut) {
  const edge = await collectSites(EDGE_SITES, (site) =>
    collectEdgeServed(a, b, site),
  );
  // Measured after the Worker queries, just before the zone's own is sent.
  const zoneWindow = zoneCut(a, b);
  const zone = zoneWindow
    ? await collectSites(ZONE_SOURCES, (source) =>
        collectZone(zoneWindow[0], zoneWindow[1], source, ZONE_QUERY),
      )
    : { lines: [], failed: [] };
  const lines = [...edge.lines, ...zone.lines];
  await influxWrite(lines, NGINX_DB, "ns");
  for (const { site, error } of edge.failed) {
    if (firstRowPending(site, state, error.message)) {
      console.warn(
        `[ae-influx] ${site.site}: no row yet (${logLine(error)}); window empty`,
      );
    } else {
      failedSites.add(site.site);
      console.error(`[ae-influx] ${site.site}: ${logLine(error)}`);
    }
  }
  // A zone source shares its `site` with the Worker dataset of the same
  // host, so it is named by its dataset, as main() names it, and a failure
  // of one is never read as a failure of the other.
  for (const { site: source, error } of zone.failed) {
    failedSites.add(source.dataset);
    console.error(`[ae-influx] ${source.dataset}: ${logLine(error)}`);
  }
  console.log(
    `[ae-influx] backfill ${new Date(a * 1000).toISOString()} → ${new Date(b * 1000).toISOString()}: ${lines.length} edge-served rows`,
  );
  return lines.length;
}

/**
 * An error message as one log line. Messages carry text from Cloudflare's
 * and InfluxDB's answers, and a CR or LF in one would start a forged entry
 * in the journal (Sonar S5145), so each run of them becomes a space.
 *
 * @param {Error} error - The error caught.
 * @returns {string} Its message on one line.
 */
function logLine(error) {
  return String(error.message).replaceAll(/[\r\n]+/gu, " ");
}

/** Reads `--name value` from argv. */
function argValue(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

/**
 * Copies one zone source's window into nginx_access.
 *
 * @param {object} state - The saved window ends.
 * @param {object} source - One entry of ZONE_SOURCES.
 * @param {number} toS - The run's end, epoch seconds.
 * @returns {Promise<{dataset: string, start?: number, written: boolean, answered: boolean, rows: number}>}
 *   What nextState() needs for this source, and the rows written.
 */
async function syncZoneSource(state, source, toS) {
  const outcome = {
    dataset: source.dataset,
    written: true,
    answered: false,
    rows: 0,
  };
  const window = siteWindow(state, source, toS, MAX_WINDOW_S);
  if (window === null) return outcome;
  outcome.start = window[0];
  try {
    const zoneLines = await collectZone(window[0], toS, source, ZONE_QUERY);
    outcome.answered = true;
    await influxWrite(zoneLines, NGINX_DB, "ns");
    outcome.rows = zoneLines.length;
  } catch (error) {
    outcome.written = false;
    console.error(`[ae-influx] ${source.dataset}: ${logLine(error)}`);
  }
  return outcome;
}

/**
 * Copies one Worker site's window into nginx_access, the way syncZoneSource
 * does for a zone source. Never throws: a failure is in the outcome.
 *
 * @param {object | null} state - The saved window ends.
 * @param {object} site - One entry of EDGE_SITES.
 * @param {number} toS - The run's end, epoch seconds.
 * @returns {Promise<{dataset: string, start?: number, written: boolean, answered: boolean, rows: number, failed: boolean}>}
 *   What nextState() needs for this site, the rows written, and whether it
 *   failed for real (a dataset with no row yet keeps its end without failing
 *   the run).
 */
async function syncEdgeSite(state, site, toS) {
  const outcome = {
    dataset: site.dataset,
    written: true,
    answered: false,
    rows: 0,
    failed: false,
  };
  const window = siteWindow(state, site, toS, MAX_WINDOW_S);
  if (window === null) return outcome;
  outcome.start = window[0];
  try {
    const edgeLines = await collectEdgeServed(window[0], toS, site);
    outcome.answered = true;
    await influxWrite(edgeLines, NGINX_DB, "ns");
    outcome.rows = edgeLines.length;
  } catch (error) {
    outcome.written = false;
    if (firstRowPending(site, state, error.message)) {
      // Its dataset has no row yet: an empty window that keeps the end.
      console.warn(
        `[ae-influx] ${site.site}: no row yet (${logLine(error)}); window empty`,
      );
    } else {
      outcome.failed = true;
      console.error(`[ae-influx] ${site.site}: ${logLine(error)}`);
    }
  }
  return outcome;
}

/**
 * The range `--backfill-from <iso> [--backfill-to <iso>]` asks for, the end
 * defaulting to the one recorded in the state file; null when the run is not
 * a backfill.
 *
 * @returns {[number, number] | null} [fromS, toS), epoch seconds.
 * @throws {Error} When the range is not a valid, non-empty one.
 */
function backfillRange() {
  const backfillFrom = argValue("--backfill-from");
  if (!backfillFrom) return null;
  const fromS = Math.floor(Date.parse(backfillFrom) / 1000);
  const toArg = argValue("--backfill-to");
  const toS = toArg
    ? Math.floor(Date.parse(toArg) / 1000)
    : JSON.parse(fs.readFileSync(STATE_FILE, "utf8")).lastEnd;
  if (
    !Number.isSafeInteger(fromS) ||
    !Number.isSafeInteger(toS) ||
    fromS >= toS
  ) {
    throw new Error("backfill: invalid range");
  }
  return [fromS, toS];
}

async function main() {
  const range = backfillRange();
  if (range) {
    await backfill(...range);
    return;
  }
  const nowS = Math.floor(Date.now() / 1000);
  // Window end: last completed 5-min bucket older than the lag guard.
  const toS = Math.floor((nowS - LAG_S) / BUCKET_S) * BUCKET_S;
  let state = null;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    // First run: every window backfills a day (MAX_WINDOW_S).
  }
  const shared = siteWindow(
    state && { lastEnd: state.lastEnd },
    { dataset: "" },
    toS,
    MAX_WINDOW_S,
  );
  const lines = shared ? await collectWindow(shared[0], toS) : [];
  // Each site reads its own window and moves its own end: one account or
  // dataset that fails is retried from where it stopped on the next run and
  // does not hold the others back (ae-sites.mjs). The Worker sites run one at
  // a time, as they always have.
  const edge = await runWithConcurrency(
    EDGE_SITES.map((site) => () => syncEdgeSite(state, site, toS)),
    1,
  );
  // The zone sources (ae-zone-rows.mjs): requests no Worker logs, each
  // source on its own window and end, like a site, and none waits for another.
  const zone = await Promise.all(
    ZONE_SOURCES.map((source) => syncZoneSource(state, source, toS)),
  );
  const written = {};
  const starts = {};
  const answered = {};
  for (const outcome of [...edge, ...zone]) {
    written[outcome.dataset] = outcome.written;
    if (outcome.start !== undefined) starts[outcome.dataset] = outcome.start;
    if (outcome.answered) answered[outcome.dataset] = true;
  }
  const rowsOf = (outcomes) => outcomes.reduce((sum, o) => sum + o.rows, 0);
  const failed =
    edge.some((outcome) => outcome.failed) ||
    zone.some((outcome) => !outcome.written);
  await influxWrite(lines);
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify(nextState(state, toS, written, starts, answered)),
  );
  console.log(
    `[ae-influx] → ${new Date(toS * 1000).toISOString()}: ${lines.length} points (cloudflare), ${rowsOf(edge)} edge-served rows and ${rowsOf(zone)} zone rows (nginx_access)`,
  );
  if (failed) process.exitCode = 1;
}

await main();
