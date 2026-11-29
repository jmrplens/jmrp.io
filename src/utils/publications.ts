import fs from "node:fs";
import path from "node:path";

import { defaultLocale, type Locale } from "@i18n/config";
import { useTranslations } from "@i18n/utils";
import { getEntry } from "astro:content";
import Cite from "citation-js"; // Library to parse BibTeX files

/**
 * Represents a single publication entry with its metadata.
 */
export interface PublicationItem {
  /** Unique ID of the publication (citation key). */
  id: string;
  /** Type of publication (e.g., 'article-journal', 'paper-conference'). */
  type: string;
  /** Title of the publication. */
  title: string;
  /** List of authors. */
  author?: { family: string; given?: string; url?: string }[];
  /** Date information, typically including year. */
  issued?: { "date-parts": number[][] };
  /** Allow arbitrary additional properties from CSL JSON. */
  [key: string]: unknown;
}

/**
 * Represents a group of publications categorized by type (e.g., Journals, Conferences).
 */
export interface PublicationGroup {
  /** Title of the group (e.g. "Journal Articles"). */
  title: string;
  /** List of publications in this group. */
  items: PublicationItem[];
}

/**
 * Strips trailing whitespace and `. , ;` punctuation from a venue/journal name
 * (BibTeX values often carry them). Implemented without a regex to avoid any
 * backtracking: strictly linear character walk.
 *
 * @param value - The raw string to clean.
 * @returns The string with trailing whitespace/punctuation removed.
 */
export function stripTrailingPunctuation(value: string): string {
  let end = value.length;
  while (end > 0 && " \t\n\r.,;".includes(value[end - 1])) end--;
  return value.slice(0, end);
}

/** Coarse display kind for a publication (drives the chip + sidebar filter). */
export type PublicationKind = "journal" | "conference" | "thesis" | "other";

/** Translation key for each publication kind's chip label. */
export const PUBLICATION_KIND_LABEL_KEY = {
  journal: "pages.publications.chipJournal",
  conference: "pages.publications.chipConference",
  thesis: "pages.publications.chipThesis",
  other: "pages.publications.chipOther",
} as const;

/**
 * Maps a CSL publication `type` to a coarse display "kind" used for the type
 * chip and the sidebar filter: `journal`, `conference`, `thesis`, or `other`.
 *
 * @param type - The CSL type string (e.g. "article-journal").
 * @returns One of the four display kinds.
 */
export function getPublicationKind(type: string): PublicationKind {
  switch (type) {
    case "article-journal":
    case "article":
    case "article-magazine": {
      return "journal";
    }
    case "paper-conference":
    case "chapter": {
      return "conference";
    }
    case "thesis":
    case "report": {
      return "thesis";
    }
    default: {
      return "other";
    }
  }
}

/**
 * The publication's note in the given locale: the BibTeX `note` field, or its
 * Spanish twin `note_es` on Spanish pages (falling back to `note`).
 *
 * @param pub - The publication.
 * @param locale - The page locale.
 * @returns The note, or undefined when the entry has none.
 */
export function publicationNote(
  pub: PublicationItem,
  locale: Locale,
): string | undefined {
  const localized = locale === "es" ? pub.note_es : undefined;
  const note = localized ?? pub.note;
  return typeof note === "string" && note.trim() !== ""
    ? note.trim()
    : undefined;
}

/**
 * Fetches, parses, and processes publications from the BibTeX file.
 * File location: src/data/publications/bibliography/papers.bib
 *
 * Process involves:
 * - Reading the .bib file.
 * - Parsing entries using citation-js.
 * - Sorting by year (descending).
 * - Matching authors with the coauthors.yml file to add profile links.
 * - Extracting custom fields (slides, poster) that citation-js might miss.
 * - Grouping into categories: Journal, Conference, Thesis, Others.
 *
 * @param locale - The locale for group titles (defaults to `defaultLocale`).
 * @returns {Promise<PublicationGroup[]>} Structured list of publication groups.
 */
export async function getPublications(
  locale: Locale = defaultLocale,
): Promise<PublicationGroup[]> {
  try {
    const filePath = path.join(
      process.cwd(),
      "src/content/publications_data/papers.bib",
    );
    const fileContents = await fs.promises.readFile(filePath, "utf-8");

    const coauthorsEntry = await getEntry("publications_data", "coauthors");
    const coauthors = coauthorsEntry?.data || {};

    /**
     * Helper to manually extract custom fields from the raw BibTeX string.
     * Used for fields like 'slides' or 'poster' which standard parsers might ignore.
     *
     * @param id - The publication ID.
     * @param field - The field name to extract.
     * @returns The field value or null if not found.
     */
    const extractCustomField = (id: string, field: string): string | null => {
      const escapeRegExp = (string: string) => {
        return string.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
      };

      // Find the specific entry block first to avoid matching fields from subsequent entries
      const escapedId = escapeRegExp(id);
      const entryRegex = new RegExp(
        String.raw`@.*?\{${escapedId},([\s\S]*?)(?=\n@|$)`,
        "i",
      );
      const entryMatch = entryRegex.exec(fileContents);

      if (!entryMatch) return null;

      const entryBody = entryMatch[1];
      const escapedField = escapeRegExp(field);
      // Match braced content {value} or unbraced value (e.g. true, 2021) up to comma or end of line
      const fieldRegex = new RegExp(
        String.raw`${escapedField}\s*=\s*(?:\{(.*?)\}|([^{},]+))`,
        "i",
      );
      const fieldMatch = fieldRegex.exec(entryBody);

      if (!fieldMatch) return null;
      return (fieldMatch[1] || fieldMatch[2] || "").trim();
    };

    type CiteStatic = new (content: string) => { data: PublicationItem[] };
    const citations = new (Cite as unknown as CiteStatic)(fileContents);
    const data = citations.data;

    data.sort((a, b) => {
      const yearA = a.issued?.["date-parts"]?.[0]?.[0] || 0;
      const yearB = b.issued?.["date-parts"]?.[0]?.[0] || 0;
      return yearB - yearA;
    });

    /**
     * Determines if a given name matches any of the provided firstname variations.
     *
     * @param bibGiven - The given name from the BibTeX entry.
     * @param firstnameVariations - List of possible firstname variations for a co-author.
     * @returns True if a match is found.
     */
    const isNameMatch = (
      bibGiven: string,
      firstnameVariations: string[],
    ): boolean => {
      // Normalize: strip trailing dot if present, e.g., "J." -> "J"
      const normalized = bibGiven.replace(/\.$/, "");

      // Treat single-character normalized bibGiven (initial) strictly
      if (normalized.length === 1) {
        const initial = normalized.toLowerCase();
        return firstnameVariations.some((variation) => {
          const v = variation.toLowerCase();
          // Match only exact initial forms (e.g., "J" or "J.")
          // Don't match full names starting with the initial
          return v === initial || v === initial + ".";
        });
      }

      // Existing loose matching for longer names
      return firstnameVariations.some(
        (n) => n === bibGiven || n.includes(bibGiven) || bibGiven.includes(n),
      );
    };

    /**
     * Enriches an array of authors with profile URLs from the co-authors map.
     *
     * @param authors - Array of author objects.
     * @returns Enriched array of authors.
     */
    const processAuthors = (
      authors: { family: string; given?: string; url?: string }[] | undefined,
    ) => {
      if (!authors) return [];
      return authors.map((author) => {
        const family = author.family;
        if (coauthors[family]) {
          const bibGiven = author.given || "";
          const match = coauthors[family].find((c) =>
            isNameMatch(bibGiven, c.firstname),
          );
          if (match) return { ...author, url: match.url };
        }
        return author;
      });
    };

    const journalArticles: PublicationItem[] = [];
    const conferencePapers: PublicationItem[] = [];
    const thesisList: PublicationItem[] = [];
    const otherPublications: PublicationItem[] = [];

    /**
     * Extracts the raw BibTeX entry string for a specific publication ID.
     *
     * @param id - The publication ID.
     * @returns The raw BibTeX entry string.
     */
    const extractRawBibtex = (id: string) => {
      const escapeRegExp = (string: string) => {
        return string.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
      };
      const escapedId = escapeRegExp(id);
      const entryRegex = new RegExp(
        String.raw`@.*?\{${escapedId},[\s\S]*?(?=\n@|$)`,
        "i",
      );
      const match = entryRegex.exec(fileContents);
      return match ? match[0].trim() : "";
    };

    /**
     * Processes a single publication item, performing filtering, enrichment, and categorization.
     *
     * @param item - The item to process.
     */
    const processItem = (item: PublicationItem) => {
      // Filter by bibtex_show
      const bibtexShow = extractCustomField(item.id, "bibtex_show");
      if (bibtexShow && bibtexShow.toLowerCase() !== "true") return;

      const type = item.type;

      // Manually inject slides/poster/pdf if missing
      item.slides ??= extractCustomField(item.id, "slides");
      item.poster ??= extractCustomField(item.id, "poster");
      item.pdf ??= extractCustomField(item.id, "pdf");
      // Spanish twin of the standard `note` field, which citation-js drops.
      item.note_es ??= extractCustomField(item.id, "note_es");

      // Extract raw bibtex entry for display/copying
      item.bibtex = extractRawBibtex(item.id);

      // Enrich authors with links
      item.author = processAuthors(item.author);

      switch (type) {
        case "article-journal": {
          journalArticles.push(item);

          break;
        }
        case "paper-conference":
        case "chapter": {
          conferencePapers.push(item);

          break;
        }
        case "thesis":
        case "report": {
          thesisList.push(item);

          break;
        }
        default: {
          otherPublications.push(item);
          break;
        }
      }
    };

    data.forEach(processItem);

    const t = useTranslations(locale);

    return [
      {
        title: t("pages.publications.journalArticles"),
        items: journalArticles,
      },
      {
        title: t("pages.publications.conferencePapers"),
        items: conferencePapers,
      },
      { title: t("pages.publications.thesis"), items: thesisList },
      { title: t("pages.publications.other"), items: otherPublications },
    ].filter((g) => g.items.length > 0);
  } catch (error) {
    console.error("Error fetching publications:", error);
    return [];
  }
}
