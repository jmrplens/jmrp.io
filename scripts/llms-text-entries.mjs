/**
 * llms.txt and llms-full.txt as entries of the URL submission ledger
 * (deploy-live.mjs).
 *
 * Neither file is in the sitemaps, so neither was ever sent to IndexNow or
 * Bing: Bing's copies still dated from August in December (GEO audit #15).
 * As the CV PDFs (cv-pdf-entries.mjs), each becomes a `loc → lastmod` entry
 * whose "lastmod" is a hash of its text. Both files state the day of the
 * build, and llms-full.txt also dates its snapshot of the contributions page
 * in prose, in both languages, so a hash of the raw text would resubmit them
 * on the first deploy of every day: {@link normalizeLlmsText} takes out what
 * moves with no edit behind it.
 *
 * @module
 */
// cspell:ignore descargas diciembre estrellas

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** The two files, at the root of the build and of the site. */
export const LLMS_FILES = ["llms.txt", "llms-full.txt"];

/** `Build-Date: 2026-12-24`, a line of its own in both files. */
const BUILD_DATE_LINE = /^Build-Date:.*$/gmu;

/** "December 24, 2026" and "24 de diciembre de 2026", as formatDate writes them. */
const LONG_DATE =
  /\b(?:\p{Lu}\p{Ll}+ \d{1,2}, \d{4}|\d{1,2} de \p{Ll}+ de \d{4})\b/gu;

/** A count of downloads or stars: "12,345 downloads", "850★", "1.200 estrellas". */
const POPULARITY_COUNT =
  /\b\d[\d.,]*\s?(?:★|(?:downloads?|stars?|descargas?|estrellas?)\b)/gu;

/**
 * Removes what changes between two builds of the same content: the build
 * date, any date written out in words, and counts of downloads and stars.
 * An edit that touches nothing else is not announced. Whitespace runs are
 * layout, not content.
 *
 * @param {string} text - The file as built.
 * @returns {string} The text to hash.
 */
export function normalizeLlmsText(text) {
  return text
    .replaceAll(BUILD_DATE_LINE, "")
    .replaceAll(LONG_DATE, "<date>")
    .replaceAll(POPULARITY_COUNT, "<count>")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

/**
 * The ledger entries of the llms files in a build.
 *
 * @param {string} distDir - The build output directory.
 * @param {string} siteUrl - The site's origin, without a trailing slash.
 * @returns {Map<string, string>} loc → `text-sha256:<hex>`, for the files the build has.
 */
export function llmsTextEntries(distDir, siteUrl) {
  return new Map(
    LLMS_FILES.filter((name) => fs.existsSync(path.join(distDir, name))).map(
      (name) => {
        const text = fs.readFileSync(path.join(distDir, name), "utf8");
        const digest = crypto
          .createHash("sha256")
          .update(normalizeLlmsText(text))
          .digest("hex")
          .slice(0, 32);
        return [`${siteUrl}/${name}`, `text-sha256:${digest}`];
      },
    ),
  );
}
