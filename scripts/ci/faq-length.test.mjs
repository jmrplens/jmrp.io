/**
 * No FAQ answer is over 120 words.
 *
 * An answer engine quotes the start of a long answer and cuts the rest, and
 * what gets cut is the caveat at the end. GEO audits #13 and #15 found long
 * answers again after each round of corrections made them grow, so the limit
 * is a test instead of a note: the direct answer goes first and the detail
 * belongs in the body of the page.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { load as loadYaml } from "js-yaml";

const CONTENT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../src/content",
);
const MAX_WORDS = 120;

/**
 * The `faq` pairs of every published post and tool, and of the pages.
 *
 * @returns {{ file: string, question: string, answer: string }[]} All pairs.
 */
function allPairs() {
  const pairs = [];
  for (const dir of ["posts/en", "posts/es", "tools/en", "tools/es"]) {
    for (const name of fs.readdirSync(path.join(CONTENT, dir))) {
      if (!name.endsWith(".mdx") || name.startsWith("_")) continue;
      const file = `${dir}/${name}`;
      const text = fs.readFileSync(path.join(CONTENT, file), "utf8");
      const { faq = [] } = loadYaml(text.split("\n---", 1)[0].slice(3));
      pairs.push(...faq.map((pair) => ({ file, ...pair })));
    }
  }
  for (const locale of ["en", "es"]) {
    const file = `page_faq/${locale}.yaml`;
    const { pages } = loadYaml(
      fs.readFileSync(path.join(CONTENT, file), "utf8"),
    );
    for (const { items } of pages) {
      pairs.push(...items.map((pair) => ({ file, ...pair })));
    }
  }
  return pairs;
}

describe("FAQ answers", () => {
  const pairs = allPairs();

  it("are found in posts, tools and pages", () => {
    assert.ok(pairs.length > 200, `only ${pairs.length} pairs read`);
  });

  it(`have at most ${MAX_WORDS} words`, () => {
    const long = pairs
      .map(({ file, question, answer }) => ({
        words: answer.trim().split(/\s+/u).length,
        file,
        question,
      }))
      .filter(({ words }) => words > MAX_WORDS)
      .map(({ words, file, question }) => `${words} ${file}: ${question}`);
    assert.deepEqual(long, []);
  });
});
