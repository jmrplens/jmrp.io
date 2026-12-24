/**
 * Homelab probed↔probe Sync Checker
 *
 * `/homelab/`'s "online" pill and KPI numerator come from nginx's health
 * probe (`/etc/nginx/lua/homelab_health.lua`, served at
 * `127.0.0.1:8999/stats/health`), while the KPI DENOMINATOR is the build-time
 * count of services flagged `probed: true` in
 * `src/components/homelab/inventory.ts`. The two rosters live in different
 * repos, so nothing structural stops them drifting, and a drift renders a
 * permanent fake outage ("n / n+1") or an impossible "n+1 / n" with no signal.
 *
 * This check closes that gap where it matters: it extracts the `probed: true`
 * service ids from the page source and compares them, as a SET, against the
 * keys the live probe actually reports. It runs meaningfully only where the
 * probe is reachable (the production server, the only place the page is
 * served with real metrics); anywhere else (CI runners, dev machines) the
 * fetch fails fast and the check SKIPS with exit 0, by design.
 *
 * It also checks the token mirror: every `HLM_*` token the page declares in
 * `ssr-tokens.ts` must have an entry in nginx's `homelab_ssr_metrics.lua`, or
 * the page prints a dash where the figure goes. Only that direction fails: a
 * token nginx knows and the page does not yet use is the normal state between
 * installing the Lua and deploying the site. Skipped where the file is absent.
 *
 * Override the probe URL with `HOMELAB_HEALTH_URL` if the stats port moves, and
 * the Lua path with `HOMELAB_SSR_LUA` to check a copy before installing it.
 *
 * Run manually: `node scripts/ci/check-homelab-probe.mjs`
 * Wired into `pnpm verify` ("Lint: Homelab probe sync").
 */

import fs from "node:fs";
import path from "node:path";

const ROSTER = path.join(process.cwd(), "src/components/homelab/inventory.ts");
const HEALTH_URL =
  process.env.HOMELAB_HEALTH_URL ?? "http://127.0.0.1:8999/stats/health";
const FETCH_TIMEOUT_MS = 4000;
const TOKENS = path.join(process.cwd(), "src/components/homelab/ssr-tokens.ts");
const SSR_LUA =
  process.env.HOMELAB_SSR_LUA ?? "/etc/nginx/lua/homelab_ssr_metrics.lua";

/**
 * Lists the tokens the page declares that nginx has no entry for.
 *
 * @param {string} registry - Source of `ssr-tokens.ts`.
 * @param {string} lua - Source of `homelab_ssr_metrics.lua`.
 * @returns {string[]} The tokens nginx would replace with a dash.
 */
function tokensMissingFromLua(registry, lua) {
  const declared = new Set(
    Array.from(registry.matchAll(/"(HLM_[A-Z0-9_]+)"/g), (m) => m[1]),
  );
  if (declared.size === 0)
    throw new Error("ssr-tokens.ts: no HLM_* tokens parsed");
  const known = new Set(
    Array.from(
      lua.matchAll(/^[ \t]*(?:map\.)?(HLM_[A-Z0-9_]+) = /gm),
      (m) => m[1],
    ),
  );
  return [...declared.difference(known)];
}

/**
 * Extracts `{ id, probed }` pairs from the roster returned by
 * `homelabServices()` in `src/components/homelab/inventory.ts`.
 *
 * Not a real parser: it walks the array literal counting brackets to find its
 * end, then splits it into object chunks on `id:` occurrences and reads each
 * chunk's `probed:` flag. Bracket counting rather than the first `];` because
 * the roster now contains an expression that ends in one (`HLM.mcpFleet[key];`
 * inside the MCP fleet map), and stopping there would silently truncate the
 * region, the sort of near-miss that still parses and quietly checks less
 * than it claims to. If the shape ever changes past what this handles, the
 * check throws rather than passing on a short read.
 *
 * @param {string} source - The module source text.
 * @returns {{ id: string, probed: boolean }[]} The declared services.
 */
function extractServices(source) {
  const anchor = source.indexOf("export async function homelabServices");
  if (anchor === -1)
    throw new Error("inventory.ts: `homelabServices` not found");
  const start = source.indexOf("return [", anchor);
  if (start === -1)
    throw new Error("inventory.ts: `homelabServices` has no array literal");

  let depth = 0;
  let end = -1;
  for (let i = source.indexOf("[", start); i < source.length; i++) {
    if (source[i] === "[") depth++;
    else if (source[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error("inventory.ts: unbalanced services array");
  const region = source.slice(start, end);

  const services = [];
  const idPattern = /\bid:\s*"([^"]+)"/g;
  const matches = [...region.matchAll(idPattern)];
  for (const [index, match] of matches.entries()) {
    const chunk = region.slice(
      match.index,
      matches[index + 1]?.index ?? region.length,
    );
    const probed = /\bprobed:\s*(true|false)\b/.exec(chunk);
    if (!probed)
      throw new Error(`inventory.ts: service "${match[1]}" has no probed flag`);
    services.push({ id: match[1], probed: probed[1] === "true" });
  }
  if (services.length === 0)
    throw new Error("inventory.ts: no services parsed");
  return services;
}

if (fs.existsSync(SSR_LUA)) {
  const missing = tokensMissingFromLua(
    fs.readFileSync(TOKENS, "utf8"),
    fs.readFileSync(SSR_LUA, "utf8"),
  );
  if (missing.length === 0) {
    console.log(`✅ Every homelab token has an entry in ${SSR_LUA}.`);
  } else {
    console.error(
      `✗ declared in ssr-tokens.ts but ABSENT from ${SSR_LUA}: ${missing.join(", ")}\n` +
        "  The page would print a dash for each of them.\n" +
        "  Fix: add them to its METRICS table and reload nginx before deploying.",
    );
    process.exitCode = 1;
  }
} else {
  console.log(`↷ ${SSR_LUA} not found; skipping the token mirror check.`);
}

const services = extractServices(fs.readFileSync(ROSTER, "utf8"));
const probedIds = new Set(
  services.filter((service) => service.probed).map((service) => service.id),
);

/** @type {{ services?: Record<string, boolean> } | undefined} */
let health;
try {
  const response = await fetch(HEALTH_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  health = await response.json();
} catch (error) {
  console.log(
    `↷ Homelab probe not reachable at ${HEALTH_URL} (${error.message}); ` +
      "skipping the probed↔probe sync check (expected off the production host).",
  );
  // No code: keep the one the token check may have set.
  process.exit();
}

const rosterIds = new Set(Object.keys(health?.services ?? {}));
const missingFromRoster = [...probedIds.difference(rosterIds)];
const missingFromPage = [...rosterIds.difference(probedIds)];

if (missingFromRoster.length === 0 && missingFromPage.length === 0) {
  console.log(
    `✅ Homelab probed roster in sync with the live probe (${[...probedIds].sort((a, b) => a.localeCompare(b)).join(", ")}).`,
  );
} else {
  if (missingFromRoster.length > 0)
    console.error(
      `✗ probed: true in the roster but ABSENT from the probe: ${missingFromRoster.join(", ")}\n` +
        "  The KPI would render a permanent fake outage (probe online < page total).\n" +
        "  Fix: add the service to /etc/nginx/lua/homelab_health.lua, or set probed: false.",
    );
  if (missingFromPage.length > 0)
    console.error(
      `✗ probed by nginx but not flagged probed: true in the roster: ${missingFromPage.join(", ")}\n` +
        '  The KPI numerator could exceed its denominator ("n+1 / n").\n' +
        "  Fix: flag the service probed: true, or drop it from homelab_health.lua.",
    );
  process.exitCode = 1;
}
