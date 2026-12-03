/**
 * The CV PDFs as entries of the URL submission ledger (deploy-live.mjs).
 *
 * The ledger announces what the sitemaps list, and the sitemaps list pages
 * only, so the six CV PDFs were never sent to IndexNow or Bing: a search
 * engine kept quoting an October PDF after the CV changed (GEO audit #14,
 * B3). Each PDF becomes one more `loc → lastmod` entry whose "lastmod" is a
 * hash of its TEXT, not of its bytes: `build:cv` recompiles the PDFs on many
 * deploys and every compile stamps new dates in the file, while the words a
 * reader or a crawler sees change far less often. A PDF is resubmitted when
 * what it says changes, and only then.
 *
 * @module
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** The CV PDFs under `<dist>/pdf/`, the names build:cv writes. */
export const CV_PDF_PATTERN = /^CV_[A-Za-z]+(?:_[A-Z]+)*\.pdf$/u;

/**
 * Extracts the text layer of a PDF with pdf-parse, the parser the ATS check
 * (scripts/cv/verify-ats.mjs) already uses. Imported lazily so a caller that
 * passes its own extractor (the tests) does not load it.
 *
 * @param {Buffer} buffer - The PDF bytes.
 * @returns {Promise<string>} The text.
 */
export async function extractPdfText(buffer) {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const { text } = await parser.getText();
    return text;
  } finally {
    await parser.destroy();
  }
}

/**
 * The ledger entries of the CV PDFs in a build.
 *
 * @param {string} distDir - The build output directory.
 * @param {string} siteUrl - The site's origin, without a trailing slash.
 * @param {(buffer: Buffer) => Promise<string>} [extract] - Text extractor.
 * @returns {Promise<Map<string, string>>} loc → `text-sha256:<hex>`; empty when the build has no CV PDF.
 */
export async function cvPdfEntries(distDir, siteUrl, extract = extractPdfText) {
  const dir = path.join(distDir, "pdf");
  if (!fs.existsSync(dir)) return new Map();
  const names = fs
    .readdirSync(dir)
    .filter((name) => CV_PDF_PATTERN.test(name))
    .toSorted((a, b) => a.localeCompare(b));
  const entries = await Promise.all(
    names.map(async (name) => {
      const text = await extract(fs.readFileSync(path.join(dir, name)));
      // Whitespace runs are layout, not content: a reflow is not a change.
      const normalized = text.replaceAll(/\s+/gu, " ").trim();
      const digest = crypto
        .createHash("sha256")
        .update(normalized)
        .digest("hex")
        .slice(0, 32);
      return [`${siteUrl}/pdf/${name}`, `text-sha256:${digest}`];
    }),
  );
  return new Map(entries);
}
