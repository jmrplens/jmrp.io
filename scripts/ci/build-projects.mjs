/**
 * Canonical project list generator.
 *
 * Writes `public/identity/projects.json` from `src/content/profile/projects.yaml`,
 * the same file /projects/ renders from, so the list exists once and is read
 * everywhere else.
 *
 * ── Why this exists ──────────────────────────────────────────────────────
 * The documentation hub (repo jmrplens.github.io, served at docs.jmrp.io) kept
 * its own copy of the same projects in `src/data/site.ts`, and the copy
 * drifted exactly as copies do: two projects shipped and were listed here but
 * not there, so their pages were missing from that host's sitemap and
 * llms.txt until someone noticed. This is the same fix the `#person` entity
 * already has, for the same reason: publish one artifact, have the consumer
 * fetch it at build time, and let a failed fetch fail the build rather than
 * ship a stale list.
 *
 * ── Why a committed file, and why not JSON-LD ────────────────────────────
 * Committed for the same reason `person.jsonld` is: consumer builds run on CI
 * runners and read it from raw.githubusercontent, never through this server's
 * Cloudflare / CrowdSec / MikroTik stack, where a blocked runner IP would
 * silently degrade them to a stale copy. Both paths serve the same bytes:
 *
 *   crawlers / humans → https://jmrp.io/identity/projects.json
 *   consumer builds   → https://raw.githubusercontent.com/jmrplens/jmrp.io/
 *                       main/public/identity/projects.json
 *
 * Plain JSON rather than JSON-LD, unlike `person.jsonld`, and the difference is
 * not cosmetic: that document IS an entity, spliced verbatim into other graphs
 * under one `@id`. This one is a DATA FEED the consumer builds its own nodes
 * from, and it carries fields with no schema.org meaning (`kicker`). Dressing
 * it as JSON-LD would claim a semantics it does not have.
 *
 * ── What consumers should do with it ─────────────────────────────────────
 * Filter. The list describes every project, including archived ones and those
 * whose documentation is just a README anchor. A consumer that publishes
 * documentation for a subset takes the subset: the hub keeps the entries whose
 * `docs` live on its own host, which is what decides membership there.
 *
 * ── Projects in development ──────────────────────────────────────────────
 * A project with `status: "upcoming"` has public documentation and a private
 * repository, and may not have stated a license yet. Its record has no
 * `repo`, no `license`/`licenseUrl` when the YAML has none, and a `sameAs`
 * without the repository. `sitemap` (the docs site's sitemap, relative to
 * `docs`) is written only when the YAML sets it; a consumer reads its absence
 * as `sitemap-index.xml`. None of this changes the record of a released
 * project.
 *
 * ── Licenses ─────────────────────────────────────────────────────────────
 * `license` is what the YAML declares: one SPDX identifier, or identifiers
 * joined by AND. `licenseUrl` is one URL for one identifier, as it always
 * was, and the list of URLs, in the expression's order, for an AND
 * expression: phonometry declares "MIT AND LicenseRef-EASA-ANP", as its
 * PyPI metadata does, so its record carries both URLs, the same list its
 * docs site states as `license` on the shared `#software` node. A consumer
 * that reads `licenseUrl` takes a string or an array. The split is the one
 * rule in `scripts/utils/license-expression.mjs`.
 *
 * ── Other names ──────────────────────────────────────────────────────────
 * `alternateName` follows `name` when the YAML states it, verbatim and in
 * its order: the other names the project's own site gives the shared
 * `#software` node, which /projects/ restates. A consumer that writes its
 * own line or node for the project can then name it the way a reader may
 * know it (phonometry shipped as PyOctaveBand until 3.0.0). Not every one is
 * a former name: Kleidos states two descriptive ones, so a consumer that
 * turns them into prose says "also known as", not "formerly".
 *
 * Usage:
 *   node scripts/ci/build-projects.mjs            # write
 *   node scripts/ci/build-projects.mjs --check    # verify it matches the YAML
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { load as parseYaml } from "js-yaml";

import { projectLicenseValue } from "../utils/license-expression.mjs";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "src/content/profile/projects.yaml");
const TARGET = path.join(ROOT, "public/identity/projects.json");

/**
 * SPDX id to canonical license URL, read from the one table the site reads.
 *
 * A .mjs script cannot import a .ts module, which is what used to justify a
 * second copy here. It can read JSON, so there is one table and no copy to
 * keep in step. `src/data/knows-about-wikidata.json` is shared the same way.
 */
const LICENSE_URLS = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/license-urls.json"), "utf8"),
);

/**
 * Projects the YAML describes, in the authored order, as flat records.
 *
 * `listings` and `sameAs` are merged into one `sameAs` array because the
 * distinction between them is a rendering decision on /projects/ (a listing is
 * a card link, the tail is not) and means nothing to a consumer that renders
 * neither. The order is preserved so the documented install path stays first.
 *
 * @param {Record<string, unknown>} raw - Parsed YAML.
 * @returns {object[]} One record per project.
 */
export function toRecords(raw) {
  const items = Array.isArray(raw) ? raw : (raw.projects ?? []);
  return items.map((p) => ({
    id: p.id,
    name: p.name,
    ...(p.alternateName && { alternateName: p.alternateName }),
    status: p.status,
    schemaType: p.schemaType,
    ...(p.applicationCategory && {
      applicationCategory: p.applicationCategory,
    }),
    ...(p.applicationSubCategory && {
      applicationSubCategory: p.applicationSubCategory,
    }),
    ...(p.kicker && { kicker: p.kicker }),
    language: p.language,
    ...(p.license && {
      license: p.license,
      licenseUrl: projectLicenseValue(p, LICENSE_URLS),
    }),
    ...(p.operatingSystem && { operatingSystem: p.operatingSystem }),
    ...(p.repo && { repo: p.repo }),
    docs: p.docs,
    ...(p.docsEs && { docsEs: p.docsEs }),
    ...(p.sitemap && { sitemap: p.sitemap }),
    description: p.summary?.en ?? "",
    descriptionEs: p.summary?.es ?? "",
    keywords: (p.topics ?? []).map((t) => t.name),
    sameAs: [
      ...(p.repo ? [p.repo] : []),
      ...(p.listings ?? []).map((l) => l.url),
      ...(p.sameAs ?? []),
    ],
    ...(p.endpointSameAs && { endpointSameAs: p.endpointSameAs }),
    // The organization that publishes the project, apart from the software's
    // own `sameAs`: a GitHub organization is not the code (Kleidos's moved
    // there on 2026-12-10, as kleidos.dev states it).
    ...(p.publisher && {
      publisher: {
        id: p.publisher.id,
        name: p.publisher.name,
        url: p.publisher.url,
        ...(p.publisher.sameAs && { sameAs: p.publisher.sameAs }),
      },
    }),
  }));
}

/**
 * The whole document, serialized exactly as it is committed.
 *
 * @param {Record<string, unknown>} raw - Parsed YAML.
 * @returns {{ count: number, serialized: string }} The project count and the
 *   file contents, trailing newline included.
 */
export function serializeDocument(raw) {
  const document = {
    $comment:
      "Generated by scripts/ci/build-projects.mjs from " +
      "src/content/profile/projects.yaml. Do not edit by hand. " +
      "Consumers: filter to the projects you actually publish.",
    generator: "https://github.com/jmrplens/jmrp.io",
    projects: toRecords(raw),
  };
  return {
    count: document.projects.length,
    serialized: `${JSON.stringify(document, null, 2)}\n`,
  };
}

/** Writes the document, or with `--check` verifies the committed one. */
function main() {
  const { count, serialized } = serializeDocument(
    parseYaml(fs.readFileSync(SOURCE, "utf8")),
  );

  if (process.argv.includes("--check")) {
    const current = fs.existsSync(TARGET)
      ? fs.readFileSync(TARGET, "utf8")
      : "";
    if (current !== serialized) {
      console.error(
        "✗ public/identity/projects.json is out of date with its YAML source.\n" +
          "  Regenerate it with: pnpm run projects:build",
      );
      process.exit(1);
    }
    console.log(
      `✓ Canonical project list is in sync with its source (${count} projects).`,
    );
    process.exit(0);
  }

  fs.mkdirSync(path.dirname(TARGET), { recursive: true });
  fs.writeFileSync(TARGET, serialized);
  console.log(`✓ Wrote ${TARGET} (${count} projects)`);
}

// Imported by its unit test, which must not write the committed file.
const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) main();
