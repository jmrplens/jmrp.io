/**
 * Unit tests for the guard that stops a build whose redirect map hides one of
 * its own pages (`src/integrations/post-build/shadowed-pages.ts`), and for the
 * retired-tag list it protects.
 *
 * The defect (GEO audit #15): post 018 took the tag "Performance", which
 * `src/data/tag-redirects.json` still listed as retired, so Nginx answered its
 * tag page with a 301 to an unrelated one.
 *
 * Everything the guard reads here is in a temp directory.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { load as loadYaml } from "js-yaml";

import { findShadowedPages } from "../../src/integrations/post-build/shadowed-pages.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");

describe("findShadowedPages", () => {
  let dist = "";

  before(() => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "shadowed-pages-"));
    for (const file of [
      "blog/tags/performance/index.html",
      "es/blog/tags/performance/index.html",
      "og/blog/tags/performance.png",
      "blog/tags/nginx/index.html",
    ]) {
      fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
      fs.writeFileSync(path.join(dist, file), "");
    }
  });

  after(() => fs.rmSync(dist, { recursive: true, force: true }));

  test("names the page and the card a redirect would hide", () => {
    assert.deepEqual(
      findShadowedPages(dist, [
        "/blog/tags/performance",
        "/blog/tags/performance/",
        "/es/blog/tags/performance/",
        "/og/blog/tags/performance.png",
        "/blog/tags/mtls/",
      ]),
      [
        "/blog/tags/performance/",
        "/es/blog/tags/performance/",
        "/og/blog/tags/performance.png",
      ],
    );
  });

  test("compares without regard to case, as the Nginx map does", () => {
    assert.deepEqual(findShadowedPages(dist, ["/blog/tags/Performance/"]), [
      "/blog/tags/Performance/",
    ]);
  });

  test("is empty when no retired tag has a page", () => {
    assert.deepEqual(
      findShadowedPages(dist, ["/blog/tags/mtls/", "/home/", "/es/home/"]),
      [],
    );
  });
});

test("no published post uses a retired tag", () => {
  const data = JSON.parse(
    fs.readFileSync(path.join(ROOT, "src/data/tag-redirects.json"), "utf8"),
  );
  const retired = new Set(
    [data.consolidated, data.retired, data.hallucinated].flatMap((group) =>
      Object.keys(group).filter((slug) => !slug.startsWith("$")),
    ),
  );
  const used = ["en", "es"].flatMap((locale) => {
    const dir = path.join(ROOT, "src/content/posts", locale);
    return fs
      .readdirSync(dir)
      .filter((name) => /^\d{3}-.*\.mdx$/u.test(name))
      .flatMap((name) => {
        const source = fs.readFileSync(path.join(dir, name), "utf8");
        const frontmatter = /^---\n([\s\S]*?)\n---/u.exec(source)?.[1] ?? "";
        const { draft, tags = [] } = loadYaml(frontmatter);
        return draft
          ? []
          : tags.map((tag) => ({ post: `${locale}/${name}`, tag }));
      });
  });
  assert.ok(used.length > 0, "no tag was read from the posts");
  assert.deepEqual(
    used.filter(({ tag }) => retired.has(tag.toLowerCase())),
    [],
  );
});
