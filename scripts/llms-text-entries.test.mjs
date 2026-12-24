// cspell:ignore autor descargas diciembre estrellas fecha instantánea recoge trabajo
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { llmsTextEntries, normalizeLlmsText } from "./llms-text-entries.mjs";

const SITE = "https://jmrp.io";

/** A build directory with the given files at its root. */
function fakeDist(files) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "llms-text-entries-"));
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dist, name), body);
  }
  return dist;
}

/** The lines of llms-full.txt that carry a date, as built on a given day. */
function fullText({ iso, en, es, downloads = "12,345", job = "PLD Space" }) {
  return [
    "# jmrp.io: Full Context",
    `Build-Date: ${iso}`,
    `Flight software engineer at ${job}.`,
    `As of ${en}, the page also names code the author contributed.`,
    `A build-time snapshot (${en}) of the author's work.`,
    `A fecha de ${es}, la página también recoge código y documentación.`,
    `Instantánea del build (${es}) del trabajo del autor.`,
    `gitlab-mcp-server: ${downloads} downloads, 850★`,
    "Unix time 0 is 1970-01-01.",
  ].join("\n");
}

const day1 = {
  iso: "2026-12-24",
  en: "December 24, 2026",
  es: "24 de diciembre de 2026",
};
const day2 = {
  iso: "2027-01-02",
  en: "January 2, 2027",
  es: "2 de enero de 2027",
  downloads: "13,002",
};

test("each file is announced at its URL, keyed by a hash of its text", () => {
  const entries = llmsTextEntries(
    fakeDist({
      "llms.txt": "index",
      "llms-full.txt": "full",
      "robots.txt": "User-agent: *",
    }),
    SITE,
  );
  assert.deepEqual(
    [...entries.keys()],
    [`${SITE}/llms.txt`, `${SITE}/llms-full.txt`],
  );
  for (const value of entries.values()) {
    assert.match(value, /^text-sha256:[0-9a-f]{32}$/u);
  }
});

test("a build on another day, with other counts, keeps the entry", () => {
  const key = (day) =>
    llmsTextEntries(fakeDist({ "llms-full.txt": fullText(day) }), SITE).get(
      `${SITE}/llms-full.txt`,
    );
  assert.equal(key(day1), key(day2));
  assert.notEqual(key(day1), key({ ...day1, job: "Power Electronics" }));
});

test("only dates in words and popularity counts are taken out", () => {
  assert.equal(
    normalizeLlmsText(
      "From April 2023 to May 2026, more than 850 GitLab operations, 254 hosts, 2038-01-19",
    ),
    "From April 2023 to May 2026, more than 850 GitLab operations, 254 hosts, 2038-01-19",
  );
  assert.equal(
    normalizeLlmsText("1.200 estrellas y 3 descargas, 24 de mayo de 2026"),
    "<count> y <count>, <date>",
  );
});

test("a build without the files announces none", () => {
  assert.equal(llmsTextEntries(fakeDist({}), SITE).size, 0);
});
