import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { CV_PDF_PATTERN, cvPdfEntries } from "./cv-pdf-entries.mjs";

/** A build directory with the given files under pdf/. */
function fakeDist(files) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "cv-pdf-entries-"));
  fs.mkdirSync(path.join(dist, "pdf"));
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dist, "pdf", name), body);
  }
  return dist;
}

/** Reads the fake PDF's bytes back as its "text". */
const asText = async (buffer) => buffer.toString("utf8");

test("only the six CV names count, never a degree or certificate PDF", () => {
  for (const name of [
    "CV_RequenaPlensJoseManuel_ENG.pdf",
    "CV_RequenaPlensJoseManuel_SPA_ATS_EXT.pdf",
  ]) {
    assert.ok(CV_PDF_PATTERN.test(name), name);
  }
  for (const name of ["TFM_Master.pdf", "cv.pdf", "CV_Old.pdf.bak"]) {
    assert.ok(!CV_PDF_PATTERN.test(name), name);
  }
});

test("each CV PDF is announced at its URL, keyed by a hash of its text", async () => {
  const dist = fakeDist({
    "CV_RequenaPlensJoseManuel_SPA.pdf": "Ingeniero",
    "CV_RequenaPlensJoseManuel_ENG.pdf": "Engineer",
    "TFM_Master.pdf": "thesis",
  });
  const entries = await cvPdfEntries(dist, "https://jmrp.io", asText);
  assert.deepEqual(
    [...entries.keys()],
    [
      "https://jmrp.io/pdf/CV_RequenaPlensJoseManuel_ENG.pdf",
      "https://jmrp.io/pdf/CV_RequenaPlensJoseManuel_SPA.pdf",
    ],
  );
  for (const value of entries.values()) {
    assert.match(value, /^text-sha256:[0-9a-f]{32}$/u);
  }
});

test("a recompile that keeps the words keeps the entry; new words move it", async () => {
  const before = await cvPdfEntries(
    fakeDist({ "CV_X_ENG.pdf": "Flight software  V&V\n engineer" }),
    "https://jmrp.io",
    asText,
  );
  const reflowed = await cvPdfEntries(
    fakeDist({ "CV_X_ENG.pdf": "Flight software V&V engineer" }),
    "https://jmrp.io",
    asText,
  );
  const changed = await cvPdfEntries(
    fakeDist({ "CV_X_ENG.pdf": "Flight software V&V engineer at PLD Space" }),
    "https://jmrp.io",
    asText,
  );
  const key = "https://jmrp.io/pdf/CV_X_ENG.pdf";
  assert.equal(before.get(key), reflowed.get(key));
  assert.notEqual(before.get(key), changed.get(key));
});

test("a build with no pdf directory announces no PDF", async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "cv-pdf-entries-"));
  assert.equal((await cvPdfEntries(dist, "https://jmrp.io", asText)).size, 0);
});
