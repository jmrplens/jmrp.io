import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

import {
  isLicenseExpression,
  licenseIdentifiers,
} from "../scripts/utils/license-expression.mjs";
import licenseUrls from "./data/license-urls.json";
import { stripExtension } from "./utils/content";

/**
 * Configuration for 'posts' content collection.
 * Defines the schema for blog posts (MDX files).
 */
const posts = defineCollection({
  loader: glob({
    // Note: "**/[^_]*.{md,mdx}" intentionally excludes files starting with "_"
    // so underscore-prefixed Markdown/MDX files (e.g. partials) are not loaded into this collection.
    pattern: "**/[^_]*.{md,mdx}",
    base: "./src/content/posts",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      slug: z
        .string()
        .regex(
          /^\d{3}-/,
          "Slug must start with a three-digit prefix (e.g. 009-my-post)",
        ),
      /** Content language. Defaults to "en" when omitted from frontmatter. */
      lang: z.enum(["en", "es"]).default("en"),
      publishedDate: z.coerce.date(),
      /**
       * Optional manual FLOOR for the revision date, no longer its source of
       * truth. `dateModified` is computed in `@utils/post-dates` as
       * max(publishedDate, updatedDate, lastVerified.date, last substantive
       * commit touching the file), so forgetting this field no longer breaks
       * the promise made at /about/#editorial. It did, on 21 of the 25 post
       * files commit 205d494 edited. Set it only to claim a date git cannot
       * know (e.g. a revision landing in a commit marked `Content-Bump: skip`).
       */
      updatedDate: z.coerce.date().optional(),
      draft: z.boolean().default(false),
      // Pins this post as the blog index hero. If none is flagged, the most
      // recent post is used as the fallback.
      featured: z.boolean().default(false),
      description: z.string().optional(),
      /**
       * The visible subtitle under the H1, when it should differ from
       * `description`.
       *
       * These two used to be the same string: the meta description was
       * rendered as the lead paragraph. They pull in opposite directions.
       * `description` is written for the SERP: under 155 characters,
       * descriptive, listing what the article covers. The lead is inside
       * `speakable`, so it is an explicit extraction target for voice
       * assistants and AI answers, and a description-style topic label
       * ("Deep dive into QUIC and HTTP/3: technical architecture, security
       * features…") gives an answer engine nothing to quote because it makes
       * no claim.
       *
       * Use a self-contained declarative sentence, ideally carrying the
       * article's most concrete number. Falls back to `description` when
       * absent, so posts that have not been rewritten keep working.
       */
      lead: z.string().optional(),
      author: z.string().optional(),
      authorEmail: z.email().optional(),
      coverImage: image().optional(),
      tags: z.array(z.string()).default([]),
      /**
       * Schema.org primary type for the post. Use "TechArticle" for engineering
       * guides/tutorials (more specific, AI-recognized) and "BlogPosting" for
       * narrative posts. Defaults to "BlogPosting".
       */
      articleType: z
        .enum(["BlogPosting", "TechArticle"])
        .default("BlogPosting"),
      /** Difficulty hint emitted on TechArticle (`proficiencyLevel`). */
      proficiencyLevel: z
        .enum(["Beginner", "Intermediate", "Expert"])
        .optional(),
      /**
       * Canonical topics for JSON-LD `about`/`mentions`, linked to Wikidata.
       * The first entry becomes `about` (primary topic); the rest `mentions`.
       * `wikidata` is the bare Q-id (e.g. "Q1133706"); verify it resolves to the
       * intended entity; a wrong Q-id is worse than none.
       */
      topics: z
        .array(
          z.object({
            name: z.string().min(1),
            wikidata: z
              .string()
              .regex(/^Q\d+$/, "wikidata must be a bare Q-id, e.g. Q1128636"),
          }),
        )
        .optional(),
      /**
       * FAQ pairs. Rendered as a visible accessible FAQ section AND emitted as
       * FAQPage JSON-LD (single source of truth). Only add genuine Q&A.
       */
      faq: z
        .array(
          z.object({
            question: z.string().min(1),
            answer: z.string().min(1),
          }),
        )
        .optional(),
      /**
       * HowTo schema for step-by-step guides. Emitted as a secondary `HowTo`
       * graph node (strong AI-assistant signal; the visible steps already live
       * in the post body). `anchor` links a step to its in-page section id.
       */
      howto: z
        .object({
          name: z.string(),
          totalTime: z.string().optional(), // ISO 8601 duration, e.g. PT30M
          tools: z.array(z.string()).optional(),
          supplies: z.array(z.string()).optional(),
          steps: z.array(
            z.object({
              name: z.string(),
              text: z.string(),
              anchor: z.string().optional(),
            }),
          ),
        })
        .optional(),
      /**
       * When the instructions were last re-tested, and against what versions.
       * Distinct from `updatedDate`, which also covers typo/prose fixes with
       * no re-verification behind them. Only set this when a re-test actually
       * happened: an invented date turns a trust signal into a checkable lie.
       *
       * It is a term of the computed `dateModified`, because a re-verification
       * IS a change to what the page claims, even when no prose moved. Post 011
       * used to advertise `dateModified: 2026-06-16` while its own byline said
       * the instructions had been re-tested on 2026-08-22.
       *
       * The markdown twin emits it as `Instructions re-tested:`, which is the
       * byline's wording too: next to `Updated:` (when the text last changed),
       * a label like "last verified" reads as a rival claim about the same act
       * rather than as a different fact.
       */
      lastVerified: z
        .object({
          date: z.coerce.date(),
          versions: z.array(z.string()).default([]),
        })
        .optional(),
    }),
});

/**
 * Configuration for 'site_config' collection.
 * Includes general site settings and social media information.
 */
const site_config = defineCollection({
  loader: glob({
    pattern: "**/*.yaml",
    base: "./src/content/site_config",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.discriminatedUnion("type", [
    /**
     * Site Config Schema (site.yaml)
     * Core site metadata: title, description, navigation, hero section.
     */
    z.object({
      type: z.literal("site"),
      title: z.string(),
      description: z.string(),
      author: z.string(),
      url: z.url(),
      keywords: z.string(),
      fediverse_creator: z.string(),
      locale: z.string(),
      name: z.string().optional(),
      jobTitle: z.string().optional(),
      social: z
        .array(
          z.object({
            link: z.string(),
            icon: z.string().optional(),
            label: z.string().optional(),
          }),
        )
        .optional(),
      // Person schema defaults for JSON-LD
      person: z
        .object({
          name: z.string(),
          /**
           * Observed name variants (handle, citation forms, ASCII folds)
           * emitted as Person `alternateName`. Multi-valued: schema.org places
           * no cardinality limit on it, and each spelling is a real alias an
           * index may hold. Only add forms seen in the wild.
           */
          alternateName: z.array(z.string()).min(1).optional(),
          jobTitle: z.string(),
          worksFor: z
            .object({
              name: z.string(),
              url: z.url().optional(),
            })
            .optional(),
          // Additional canonical entity URLs for JSON-LD `sameAs` that should NOT
          // appear as footer social icons (e.g. Google Scholar, ORCID, ResearchGate).
          // Merged with `social_links` to build the full Person `sameAs` array.
          sameAs: z.array(z.url()).optional(),
          // Topics emitted as Person `knowsAbout` on every page, so single-page
          // AI crawls still see the entity's expertise profile.
          knowsAbout: z.array(z.string()).optional(),
        })
        .optional(),
      // Social links for JSON-LD sameAs and dynamic rendering
      social_links: z
        .array(
          z.object({
            name: z.string(),
            url: z.url(),
            icon: z.string().optional(),
            rel: z.string().optional(),
            // `false` keeps the entry out of the nav drawer while it still
            // gets its <link rel="me"> and its place in sameAs: for a
            // profile that reciprocates rel="me" but is not worth a menu row.
            drawer: z.boolean().optional(),
          }),
        )
        .optional(),
      // 'type' is now the discriminator, removing the generic string field if it was meant for something else,
      // but based on context 'type: "site"' is what we want.
      // If the original 'type' field held other data, we'd need to rename the discriminator,
      // but usually 'type' works well. The original file had `type: z.string()` in the first object.
      theme_color: z.string(),
      background_color: z.string().optional(),
      nav: z.array(z.object({ label: z.string(), href: z.string() })),
      hero: z.object({
        title: z.string(),
        subtitle: z.string(),
        bio: z.array(z.string()),
      }),
      featured_projects: z.array(z.string()).optional(),
      // Language-neutral technical facts shown in the homepage hero "whoami"
      // terminal. Localized copy (e.g. `role`) stays in the i18n layer; these
      // are data, not prose, so they live here (like `sameAs`).
      terminal: z
        .object({
          focus: z.string(),
          base: z.string(),
        })
        .optional(),
      shortcuts: z
        .array(
          z.object({
            name: z.string(),
            url: z.string(),
            description: z.string().optional(),
          }),
        )
        .optional(),
    }),
    /**
     * Socials Config Schema (socials.yaml)
     * Social media usernames and custom social links.
     */
    z.object({
      type: z.literal("socials"),
      github_username: z.string().optional(),
      gitlab_username: z.string().optional(),
      linkedin_username: z.string().optional(),
      mastodon_username: z.string().optional(),
      bluesky_handle: z.string().optional(),
      bluesky_did: z.string().optional(),
      /** X (Twitter) handle, without the @; the footer link and `twitter:creator`. */
      x_username: z.string().optional(),
      scholar_userid: z.string().optional(),
      orcid_id: z.string().optional(),
      /** Credly username: its public badges are read at build time
       * (`scripts/credly/badges.mjs`) into `src/data/credly-badges.json`. */
      credly_username: z.string().optional(),
      matrix_id: z.string().optional(),
      work_url: z.url().optional(),
      custom_social: z
        .array(
          z.object({
            title: z.string(),
            url: z.url(),
            icon: z.string().optional(),
            icon_name: z.string().optional(),
            icon_light: z.string().optional(),
            icon_dark: z.string().optional(),
            rel: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ]),
});

/**
 * A URL restricted to safe schemes (http/https/mailto) or root-relative paths,
 * since these values are later rendered as `href`.
 */
const safeUrl = z
  .string()
  .refine(
    (u) =>
      !u.startsWith("//") &&
      (/^(https?:|mailto:)/i.test(u) || u.startsWith("/")),
    "URL must be http(s), mailto:, or a root-relative path (no //host)",
  );

/**
 * Generic CV link. `kind` tags contact links in `basics`; `ariaLabel`
 * disambiguates links with the same visible text.
 */
const CVLink = z.object({
  label: z.string(),
  url: safeUrl,
  kind: z.string().optional(),
  ariaLabel: z.string().optional(),
});

/** An organization/entity (with optional short name + URL). */
const CVOrg = z.object({
  name: z.string(),
  short: z.string().optional(),
  url: safeUrl.optional(),
  /**
   * The key of SCHOOLS (src/utils/person.ts) this organization IS, so /cv/'s
   * JSON-LD names the same entity the canonical `#person` studied at.
   */
  school: z.string().optional(),
  /** The key of SCHOOLS this organization is a unit of (a faculty, a campus). */
  partOf: z.string().optional(),
});

/**
 * ATS-generator hints (ignored by the website). Control the concise ("normal")
 * ATS profile: whether the item/section appears, and condensed org/summary/bullets.
 * On a project, `summary` stands in for its `description`.
 */
const CVAts = z.object({
  normal: z.boolean().optional(),
  org: z.string().optional(),
  summary: z.string().optional(),
  bullets: z.array(z.string()).optional(),
});

/** A grouped list of publications embedded under an experience/education entry. */
const CVPubGroup = z.object({
  heading: z.string(),
  items: z.array(z.string()),
});

/**
 * Header / identity block (name, headline, contact, profile summary).
 *
 * `availability` and `objetivo` are job-search signals. They stay in the YAML
 * but are published only while `showJobSearch` is true: the transform blanks
 * both otherwise, so no page, markdown twin or schema can print them. The PDF
 * generators read the YAML directly and apply the same rule through
 * `scripts/cv/job-search.mjs`.
 */
const CVBasics = z
  .object({
    name: z.string(),
    headline: z.string(),
    location: z.string(),
    /** Work-mode preference (e.g. "On-site, remote or hybrid"). */
    availability: z.string().optional(),
    /** Publish `availability` and `objetivo`. Hidden unless set to true. */
    showJobSearch: z.boolean().default(false),
    email: z.string().optional(),
    /** Profile summary (inline markdown). */
    profile: z.string(),
    links: z.array(CVLink),
    /**
     * Job-search target role categories shown as chips in the CV sidebar.
     * These are NOT claimed positions: they describe the roles the author
     * is actively targeting (e.g. ["Firmware", "Software", "QA"]).
     */
    objetivo: z.array(z.string()).optional(),
    /**
     * Language proficiencies shown in the CV sidebar.
     * `level` should be written in the locale's own language (e.g. "Nativo").
     */
    idiomas: z
      .array(z.object({ name: z.string(), level: z.string() }))
      .optional(),
  })
  .transform((basics) => ({
    ...basics,
    availability: basics.showJobSearch ? basics.availability : undefined,
    objetivo: basics.showJobSearch ? basics.objetivo : undefined,
  }));

/** A downloadable CV file within a download format group. */
const CVDownloadFile = z.object({
  lang: z.string(),
  label: z.string(),
  url: safeUrl,
  download: z.string(),
});

/** A CV download format group (e.g. ATS concise / ATS full / Design). */
const CVDownload = z.object({
  format: z.string(),
  note: z.string().optional(),
  recommended: z.boolean().optional(),
  files: z.array(CVDownloadFile),
});

/** Common fields for chronological entries (text fields are inline markdown). */
const CVChronoBase = {
  org: z.array(CVOrg),
  department: CVOrg.optional(),
  location: z.string().optional(),
  period: z.union([z.string(), z.number()]).optional(),
  summary: z.string().optional(),
  notes: z.array(z.string()).optional(),
  bullets: z.array(z.string()).optional(),
  pubGroups: z.array(CVPubGroup).optional(),
  links: z.array(CVLink).optional(),
  ats: CVAts.optional(),
};

/** An experience (job/role) entry. */
const CVExperienceItem = z.object({ role: z.string(), ...CVChronoBase });

/** An education entry (adds downloads for diplomas/transcripts). */
const CVEducationItem = z.object({
  degree: z.string(),
  ...CVChronoBase,
  documents: z.array(CVLink).optional(),
});

/** An individual skill or tool. */
const CVSkillItem = z.object({
  name: z.string(),
  icon: z.string().optional(),
  level: z.number().optional(),
  note: z.string().optional(),
});

/** A grouped collection of skills. */
const CVSkillGroup = z.object({
  category: z.string(),
  icon: z.string().optional(),
  items: z.array(CVSkillItem),
});

/** A featured open-source / portfolio project. */
const CVProjectItem = z.object({
  name: z.string(),
  tech: z.string().optional(),
  icon: z.string().optional(),
  description: z.string().optional(),
  metrics: z.array(z.string()).optional(),
  links: z.array(CVLink).optional(),
  ats: CVAts.optional(),
});

/** A certificate or award. */
const CVCertificateItem = z.object({
  name: z.string(),
  school: z.string().optional(),
  hours: z.string().optional(),
  url: safeUrl.optional(),
  ariaLabel: z.string().optional(),
});

/** A grouped collection of certificates. */
const CVCertificateGroup = z.object({
  category: z.string(),
  icon: z.string().optional(),
  items: z.array(CVCertificateItem),
});

/** CV body sections, discriminated by an explicit `kind`. */
const CVSection = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("experience"),
    title: z.string(),
    items: z.array(CVExperienceItem),
    ats: CVAts.optional(),
  }),
  z.object({
    kind: z.literal("education"),
    title: z.string(),
    items: z.array(CVEducationItem),
    ats: CVAts.optional(),
  }),
  z.object({
    kind: z.literal("skills"),
    title: z.string(),
    groups: z.array(CVSkillGroup),
    ats: CVAts.optional(),
  }),
  z.object({
    kind: z.literal("projects"),
    title: z.string(),
    items: z.array(CVProjectItem),
    ats: CVAts.optional(),
  }),
  z.object({
    kind: z.literal("certificates"),
    title: z.string(),
    groups: z.array(CVCertificateGroup),
    ats: CVAts.optional(),
  }),
]);

/**
 * Configuration for 'cv' data collection.
 * Each locale file (`{es,en}.yaml`) is one document: a header (`basics`),
 * downloadable PDFs (`downloads`), and the CV body (`sections`).
 */
const cv = defineCollection({
  loader: glob({
    pattern: "**/*.yaml",
    base: "./src/content/cv",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.object({
    basics: CVBasics,
    downloads: z.array(CVDownload),
    sections: z.array(CVSection),
  }),
});

/**
 * Configuration for 'publications_data' collection.
 * Stores co-author mapping and other publication-related metadata.
 */
const publications_data = defineCollection({
  loader: glob({
    pattern: "**/*.yaml",
    base: "./src/content/publications_data",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.record(
    z.string(),
    z.array(
      z.object({
        firstname: z.array(z.string()),
        url: z.url(),
      }),
    ),
  ),
});

/**
 * Configuration for 'tools' content collection.
 * Defines the schema for interactive tool pages (MDX files).
 */
const tools = defineCollection({
  loader: glob({
    pattern: "**/[^_]*.mdx",
    base: "./src/content/tools",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    /** Content language. Defaults to "en" when omitted from frontmatter. */
    lang: z.enum(["en", "es"]).default("en"),
    description: z.string(),
    subtitle: z.string().optional(),
    icon: z.string(),
    category: z.enum([
      "security",
      "developer",
      "network",
      "embedded",
      "mikrotik",
    ]),
    tags: z.array(z.string()).default([]),
    // No `appComponent`/`appProps` here: since the per-tool CSS split
    // (2026-08-22) the MDX imports its own app and passes its own props, so a
    // frontmatter copy of that name could only ever drift out of sync. The one
    // consumer left (sitemap-post-dates.ts, which folds the app component's
    // git date into the tool's <lastmod>) reads the MDX import statement
    // itself, which is the single source of truth.
    publishedDate: z.coerce.date().optional(),
    updatedDate: z.coerce.date().optional(),
    /**
     * FAQ pairs for the tool. Rendered as a visible accessible FAQ section AND
     * emitted as FAQPage JSON-LD (single source of truth). Only genuine Q&A.
     */
    faq: z
      .array(
        z.object({
          question: z.string().min(1),
          answer: z.string().min(1),
        }),
      )
      .optional(),
    /**
     * Short feature bullets for the tool, emitted as SoftwareApplication
     * `featureList` JSON-LD to give AI engines a richer capability description.
     */
    features: z.array(z.string()).optional(),
  }),
});

/**
 * Configuration for the 'profile' collection (About / Uses pages).
 * Each YAML file is one document, discriminated by `type`. Bilingual prose is
 * kept in `en`/`es` blocks so each page is a single localized source of truth.
 */
const LocalizedString = z.object({ en: z.string(), es: z.string() });

const AboutLocale = z.object({
  kicker: z.string(),
  title: z.string(),
  lead: z.array(z.string()),
  note: z.string(),
  labels: z.object({
    build: z.string(),
    writesAbout: z.string(),
    projects: z.string(),
    education: z.string(),
    contact: z.string(),
  }),
  build: z.array(z.string()),
  writesAbout: z.array(z.string()),
  education: z.array(
    z.object({
      degree: z.string(),
      org: z.string(),
      year: z.string(),
      note: z.string(),
    }),
  ),
});

const aboutSchema = z.object({
  type: z.literal("about"),
  /** Project names curated from the CV's "Open Source Projects" section. */
  featuredProjects: z.array(z.string()),
  person: z.object({
    jobTitle: LocalizedString,
    description: LocalizedString,
    knowsAbout: z.array(z.string()),
    /**
     * Machine-readable contact emitted as Person `email`. Already public in
     * `public/.well-known/security.txt`; the visible address stays obfuscated.
     */
    email: z.email().optional(),
    /**
     * Funding pages, each emitted as a `DonateAction` under `potentialAction`
     * and shown as a link in the support section of /projects/, in this
     * order. An empty list emits no action and no section.
     *
     * Deliberately NOT `sameAs` entries: that list exists so a consumer can
     * resolve two URLs to one entity, and a funding page is not an identity,
     * it is somewhere to act. `DonateAction` is the vocabulary schema.org has
     * for exactly that.
     */
    funding: z
      .array(
        z.object({
          url: z.url(),
          /**
           * The action's `name`, emitted as language-tagged literals, and the
           * visible text of its link.
           *
           * Required, not optional, on purpose: the first action reached
           * production carrying an untagged English sentence, the only
           * authored prose in a document six external sites splice in next to
           * Spanish copy. A mandatory label means that cannot come back by
           * omission.
           */
          label: LocalizedString,
        }),
      )
      .default([]),
    /**
     * The professions, newest first, emitted as `hasOccupation`: one `Role`
     * per entry, wrapping the `Occupation` with the years it covers.
     * `Occupation` has no dates of its own, and schema.org's definition of
     * `hasOccupation` says to date past professions with a Role. The first
     * entry is the most recent profession, and the only one that may omit
     * `endDate` (for a profession held now).
     * Deliberately not `worksFor`, which reads as present tense: the canonical
     * entity names no employer, current or past (/cv/ adds the employers as
     * dated `OrganizationRole` nodes). Years only, the precision /about/
     * states them in.
     */
    occupations: z
      .array(
        z.object({
          name: LocalizedString,
          description: LocalizedString,
          startDate: z.string().regex(/^\d{4}$/),
          endDate: z
            .string()
            .regex(/^\d{4}$/)
            .optional(),
          /** The cities, emitted as `occupationLocation`. */
          locations: z
            .array(
              z.object({
                locality: z.string(),
                region: z.string(),
                country: z.string(),
              }),
            )
            .default([]),
        }),
      )
      .default([])
      .refine(
        (list) =>
          list.every(
            (entry, index) =>
              (index === 0 || entry.endDate !== undefined) &&
              (entry.endDate === undefined ||
                entry.startDate <= entry.endDate) &&
              (index === 0 || entry.startDate <= list[index - 1].startDate),
          ),
        "occupations: newest first, startDate <= endDate, and only the first may omit endDate",
      ),
    /**
     * The studies, newest first, emitted as dated `alumniOf` Roles; a finished
     * one (with `credential`) is also a `hasCredential`. `school` is a key of
     * SCHOOLS in src/utils/person.ts, checked when the node is built.
     */
    education: z
      .array(
        z.object({
          school: z.string(),
          name: LocalizedString,
          startDate: z
            .string()
            .regex(/^\d{4}$/)
            .optional(),
          endDate: z.string().regex(/^\d{4}$/),
          credential: z
            .object({
              /** Defaults to the study's own name. */
              name: LocalizedString.optional(),
              category: z.string(),
              /** European Qualifications Framework level, 1 to 8. */
              eqfLevel: z.number().int().min(1).max(8),
            })
            .optional(),
        }),
      )
      .default([])
      .refine(
        (list) =>
          list.every(
            (entry, index) =>
              (entry.startDate === undefined ||
                entry.startDate <= entry.endDate) &&
              (index === 0 || entry.endDate <= list[index - 1].endDate),
          ),
        "education: newest first and startDate <= endDate",
      ),
    /**
     * Positions he holds now, emitted as `worksFor` Roles. A finished one is
     * removed from here (the CV keeps its record), since `worksFor` reads in
     * the present tense.
     */
    employment: z
      .array(
        z.object({
          organization: z.object({
            name: z.string(),
            legalName: z.string().optional(),
            url: z.url().optional(),
            /** The organization's Wikidata item, checked before use. */
            sameAs: z.url().optional(),
          }),
          roleName: LocalizedString,
          startDate: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/),
        }),
      )
      .default([]),
    /** Organizations he belonged to, emitted as dated `memberOf` Roles. */
    memberships: z
      .array(
        z.object({
          organization: z.object({
            name: z.string(),
            alternateName: z.string().optional(),
            url: z.url().optional(),
            description: LocalizedString.optional(),
          }),
          roleName: LocalizedString,
          startDate: z.string().regex(/^\d{4}$/),
          endDate: z
            .string()
            .regex(/^\d{4}$/)
            .optional(),
        }),
      )
      .default([]),
    /** The parts of `name`, emitted as `givenName` and `familyName`. */
    givenName: z.string().optional(),
    familyName: z.string().optional(),
    /**
     * Identifiers besides ORCID (derived from site.yaml `sameAs`), emitted
     * after it in `identifier` as `PropertyValue` nodes.
     */
    identifiers: z
      .array(
        z.object({
          propertyID: z.string(),
          value: z.string(),
          url: z.url().optional(),
        }),
      )
      .default([]),
    /**
     * Languages emitted as `knowsLanguage`. `code` is a BCP-47 tag. schema.org
     * has no proficiency property, so fluency is expressed by order only,
     * never invented as a field.
     */
    knowsLanguage: z
      .array(z.object({ name: z.string(), code: z.string() }))
      .optional(),
    /** City-level home location emitted as `homeLocation`; no street address. */
    homeLocation: z
      .object({
        locality: z.string(),
        region: z.string().optional(),
        country: z.string(),
      })
      .optional(),
  }),
  en: AboutLocale,
  es: AboutLocale,
});

/** One entry in a Uses group. `href` is optional and, per the "only mine"
 * link policy, is only set on the author's own projects/services (paths like
 * `/homelab/` are localized at render; full URLs are used verbatim). */
const UsesItem = z.object({
  name: z.string(),
  detail: z.string(),
  href: z.string().optional(),
});

const UsesLocale = z.object({
  kicker: z.string(),
  title: z.string(),
  intro: z.string(),
  groups: z.array(
    z.object({
      label: z.string(),
      intro: z.string(),
      items: z.array(UsesItem),
    }),
  ),
});

const usesSchema = z.object({
  type: z.literal("uses"),
  en: UsesLocale,
  es: UsesLocale,
});

/**
 * A Wikidata-grounded subject of a project. `wikidata` is a Q-id verified via
 * the `wbgetentities` API (label AND description read before adoption), so a
 * search engine that has never seen the project can still place it in a field
 * it does know. The first topic becomes schema.org `about`, the rest
 * `mentions` (the same split blog posts use).
 */
const ProjectTopic = z.object({
  name: z.string(),
  wikidata: z.string().regex(/^Q\d+$/, "Wikidata Q-id, e.g. Q37227"),
});

/**
 * One open-source project shown on /projects/ and emitted as a JSON-LD node
 * authored by the canonical `#person`. See the header comment in
 * `src/content/profile/projects.yaml` for the editing rules; in particular,
 * `name`/`summary.en` must not contradict what the project's own docs site
 * publishes for the same `#software` @id.
 */
const ProjectEntry = z.object({
  /**
   * GitHub repo name (private repositories included); also derives the
   * `#software` @id, through the one rule in `scripts/utils/software-id.mjs`.
   */
  id: z.string(),
  /** Canonical entity name (may differ from the repo name). */
  name: z.string(),
  /**
   * Where the project is in its life, which decides the group it renders in
   * on /projects/ and what its card, its JSON-LD node and its entry in
   * `public/identity/projects.json` may claim:
   *
   * - `active`: maintained and released.
   * - `upcoming`: in development, with public documentation and a repository
   *   that is still private. Its card has no repository link, no stars and
   *   no downloads; its node has no `codeRepository`, takes its `url` and its
   *   @id from `docs`, and carries `creativeWorkStatus: "In development"`.
   * - `archived`: no longer maintained, kept public and read-only.
   */
  status: z.enum(["active", "archived", "upcoming"]),
  schemaType: z.enum(["SoftwareApplication", "SoftwareSourceCode"]),
  /** SoftwareApplication only; omitted for SoftwareSourceCode nodes. */
  applicationCategory: z.string().optional(),
  applicationSubCategory: z.string().optional(),
  language: z.string(),
  /**
   * One SPDX identifier, or identifiers joined by AND when the project
   * declares an expression in its package metadata (phonometry: "MIT AND
   * LicenseRef-EASA-ANP", as PyPI states it). Each identifier maps to a
   * license URL in `src/data/license-urls.json`, through the one rule in
   * `scripts/utils/license-expression.mjs`; `OR`, `WITH` and parentheses are
   * refused. Required for `active` and `archived`. Optional only for
   * `upcoming`: a project that has not published its code may not have
   * stated its terms yet, and an absent license is better than an invented
   * one.
   */
  license: z
    .string()
    .refine(isLicenseExpression, {
      message:
        "expected one SPDX identifier, or identifiers joined by AND (no OR, WITH or parentheses)",
    })
    .optional(),
  /**
   * The license URL the project's own site states, when it is not the one
   * `src/data/license-urls.json` maps `license` to: one URL, or one per
   * identifier of an AND expression, in its order. The shared `#software`
   * node carries the same license value(s) on both sites, one URL for one
   * identifier and the list for an AND expression, so the site's form wins
   * for that project; the table stays the default for the rest. Added for
   * phonometry, which no longer needs it since every docs site moved to
   * OSI's /license/<id> form (2026-11-02). Kleidos sets it since
   * 2026-11-08: its own site states the SPDX page.
   */
  licenseUrl: z.union([z.url(), z.array(z.url()).min(2)]).optional(),
  /**
   * Public repository URL. Required for `active` and `archived`; absent for
   * `upcoming` while the repository is private (a link to it would be a 404
   * for every reader).
   */
  repo: z.url().optional(),
  /** Documentation entry point (a docs site, or the repo README anchor). */
  docs: z.url(),
  /** Spanish documentation, when the project publishes a translated site. */
  docsEs: z.url().optional(),
  /**
   * The reference of the project's code (its API documentation), when it
   * lives apart from `docs` (Kleidos: api.kleidos.dev). A card link, a line
   * in the markdown twin and a `WebSite` in the node's `subjectOf`: schema.org
   * gives SoftwareSourceCode no documentation property (`softwareHelp` is
   * SoftwareApplication's), and the reference is a work about the code.
   */
  reference: z.url().optional(),
  /**
   * Main sections of the project's documentation, as card links and one line
   * of the markdown twin, for a site large enough that its home page alone
   * says little about where to go (phonometry: filters, levels, room
   * acoustics...). Navigation only, never JSON-LD. `url` is the English page
   * and `urlEs` its Spanish one; the label names the section in each locale.
   */
  sections: z
    .array(
      z.object({
        label: LocalizedString,
        url: z.url(),
        urlEs: z.url().optional(),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
  /**
   * The project site's sitemap, as a path relative to `docs`, for the
   * documentation hub's robots.txt. Absent means `sitemap-index.xml`, the
   * file every Starlight site publishes; set it only for a site that
   * publishes something else (a hand-built site with a plain `sitemap.xml`).
   * Exported in `public/identity/projects.json` only when set.
   */
  sitemap: z
    .string()
    .regex(
      /^(?!\/)(?![a-z][a-z\d+.-]*:)[\w./-]+\.xml$/iu,
      "a relative path to an .xml file, e.g. sitemap.xml",
    )
    .optional(),
  /**
   * Two fields that exist for the documentation hub (repo
   * `jmrplens.github.io`, served at docs.jmrp.io), which consumes this list
   * at build time the way the five project sites
   * consume `#person`. They live here rather than there so that adding a
   * project stays one edit in one repository.
   *
   * `kicker` is the short editorial label its card shows ("Security ·
   * networking"), which nothing on jmrp.io renders. `operatingSystem` feeds
   * the SoftwareApplication node that hub emits, and jmrp.io's own node for
   * the same @id, and the /projects/ card shows it as "Runs on" (a claim
   * about where the software runs, not the CI matrix). Both are optional: a project
   * whose documentation does not live on that host never reaches it, and the
   * hub filters on exactly that.
   */
  kicker: z.string().optional(),
  operatingSystem: z.string().optional(),
  /**
   * Where a public, already-running instance of this software is documented
   * and can be tried (currently the MCP servers on mcp.jmrp.io). It points at
   * that page, NOT at the raw endpoint: the MCP endpoints answer 405 to the
   * `GET` a browser would send, so linking them directly would hand the reader
   * an error page instead of the thing.
   *
   * Rendered as a card link only, never emitted in JSON-LD: the running
   * instance is a different entity from the program, and the site that hosts
   * it already publishes that node and ties it to this project's `#software`
   * @id through `targetProduct`.
   */
  hosted: z.url().optional(),
  /** Spanish page for the hosted instance, when it publishes one. */
  hostedEs: z.url().optional(),
  /**
   * The raw, callable endpoint of the running instance (currently the MCP
   * servers on mcp.jmrp.io). Presence of this field is what marks a project
   * as part of the self-hosted MCP fleet: BaseHead's `owns` and
   * `scripts/ci/build-identity.mjs` derive the `<endpoint>#api` @ids from it,
   * the /homelab/ MCP card lists it, and llms.txt's MCP section iterates it.
   * One YAML edit is all a new server needs. Unlike `hosted`, this URL is for
   * MACHINES (`POST` transport; a browser `GET` answers 405 by design).
   */
  endpoint: z.url().optional(),
  /**
   * Name under which the server is published in the official MCP Registry
   * (`io.github.<owner>/<repo>`). The registry is API-only (it has no page to
   * link), so this is emitted as a JSON-LD `identifier`, not as `sameAs`: it
   * identifies the software in a namespace, which is exactly what a
   * PropertyValue identifier is for.
   */
  registryId: z
    .string()
    .regex(/^[a-z0-9.-]+\/[\w.-]+$/, "MCP Registry name, e.g. io.github.me/srv")
    .optional(),
  /**
   * The third-party listings worth navigating to: the package indexes, hubs
   * or catalogues where a reader can find the project published (npm, PyPI,
   * the CrowdSec Hub, an MCP directory). Unlike `sameAs`, these are RENDERED
   * as card links: a listing is where the software is distributed and
   * reviewed, which is navigation a reader wants, not just an identity signal.
   *
   * More than one because they answer different questions: a package index
   * answers "how do I install it", a directory answers "who else has seen
   * it", and neither substitutes for the other. Capped at three because the
   * card's link row already carries the repo, the docs and, for the MCP
   * servers, a hosted instance: five links is where it stops being a row and
   * starts being a list. Order is authored, and it is the order rendered.
   *
   * Every URL here is folded into the JSON-LD `sameAs` array automatically
   * (`buildProjectSchema`), so each is authored once and must NOT be repeated
   * under `sameAs`. `icon` is a bare Iconify id (`collection:name`), picked up
   * by the UnoCSS YAML extractor without the `i-` prefix.
   */
  listings: z
    .array(
      z.object({
        /** Proper noun of the registry ("PyPI", "npm"); not translated. */
        label: z.string(),
        url: z.url(),
        /** Bare Iconify id, e.g. `simple-icons:pypi`. */
        icon: z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/, "bare Iconify id"),
      }),
    )
    .min(1)
    .max(3)
    .optional(),
  /** Extra canonical URLs for the software entity (registries, PyPI, DOI). */
  sameAs: z.array(z.url()).optional(),
  /**
   * Pages that describe the RUNNING endpoint (`endpoint`), not the program:
   * uptime probes, live audits. They are `sameAs` of the `<endpoint>#api`
   * node mcp.jmrp.io publishes, which /projects/ restates as a partial node,
   * and never of `#software` (GEO audit #9). Only meaningful with `endpoint`.
   */
  endpointSameAs: z.array(z.url()).optional(),
  topics: z.array(ProjectTopic).min(1),
  summary: LocalizedString,
  /**
   * Shorter copy for the homepage's featured card, when `summary` is too long
   * for one. Display-only: never emitted in JSON-LD and never compared against
   * the project's own docs site, so it carries no `#software` contract.
   */
  cardSummary: LocalizedString.optional(),
  /**
   * One fact about the project the reader needs beside `summary`, such as who
   * maintains it when its repository belongs to somebody else's organization.
   * Shown on the /projects/ card and in its markdown twin. Display-only, like
   * `cardSummary`: `summary` must stay word for word what the docs site states.
   */
  note: LocalizedString.optional(),
  /**
   * More of what the project's own site states on the shared `#software`
   * node, restated so both publishers say the same: the other names it goes
   * by, the one line that tells it apart from other things with its name, and
   * its keywords. Each is emitted only when present, and copied verbatim from
   * that site like `name` and `summary`.
   */
  alternateName: z.array(z.string()).min(1).optional(),
  disambiguatingDescription: LocalizedString.optional(),
  keywords: LocalizedString.optional(),
  /**
   * The project's own site states `programmingLanguage` as a ComputerLanguage
   * node rather than the bare name, so jmrp.io writes it the same way and
   * the merged node holds one value instead of the same language twice in
   * two forms.
   */
  languageNode: z.boolean().optional(),
  /**
   * Three more properties the project's own site may state on the shared
   * node, restated only for the projects whose site does, so jmrp.io says
   * neither less nor more than that site about them.
   *
   * `copyrightHolder: person` emits the canonical `#person` reference, the
   * only holder these projects have. `isAccessibleForFree` overrides the
   * default, which is `true` for released software and absent for an
   * `upcoming` project (whose site may still state it: Kleidos's does).
   * It never adds the zero-price `Offer`, which stays for released
   * SoftwareApplication nodes. `runtimePlatform` is the framework or runtime
   * the code targets ("ESP-IDF"); schema.org defines it on
   * SoftwareSourceCode only, so it is refused on any other `schemaType`.
   */
  copyrightHolder: z.literal("person").optional(),
  isAccessibleForFree: z.boolean().optional(),
  runtimePlatform: z.string().optional(),
  /**
   * The organization that publishes the project, as its own site states it
   * under its own @id, embedded as the node's `publisher` (Kleidos:
   * `https://kleidos.dev/#organization`). Restated field by field like the
   * rest of the shared node. Its `sameAs` holds the organization's presences
   * (a GitHub organization is an organization, not a code tree, so it is
   * never a `sameAs` of the software), and the card's "All listings"
   * popover shows them beside the project's own. `founder: person` emits the
   * canonical `#person` reference.
   */
  publisher: z
    .object({
      id: z.url(),
      name: z.string(),
      url: z.url(),
      logo: z.url().optional(),
      founder: z.literal("person").optional(),
      sameAs: z.array(z.url()).optional(),
    })
    .optional(),
});

/**
 * What is wrong with a project's `license` and `licenseUrl` taken together:
 * every identifier of the license must resolve to a URL, either from
 * `licenseUrl` (one per identifier, in its order) or from the table. Without
 * this, an identifier the table lacks would be published as if it were its
 * own URL, on the card, the node and in projects.json. An expression the
 * grammar refuses is reported by the `license` field itself, not here.
 *
 * @param project - The project entry as the schema parsed it.
 * @param project.id - Its id, named in each message.
 * @param project.license - Its SPDX expression, when it has one.
 * @param project.licenseUrl - Its own license URL or URLs, when given.
 * @returns One issue per problem, ready for `ctx.addIssue`.
 */
function licenseIssues(project: {
  id: string;
  license?: string;
  licenseUrl?: string | string[];
}): { code: "custom"; path: string[]; message: string }[] {
  if (project.license === undefined || !isLicenseExpression(project.license)) {
    return [];
  }
  const identifiers = licenseIdentifiers(project.license);
  if (project.licenseUrl !== undefined) {
    const stated = [project.licenseUrl].flat();
    if (stated.length === identifiers.length) return [];
    return [
      {
        code: "custom",
        path: ["licenseUrl"],
        message: `${project.id}: \`licenseUrl\` gives ${stated.length} URL(s) for the ${identifiers.length} identifier(s) of "${project.license}"; give one per identifier, in its order`,
      },
    ];
  }
  return identifiers
    .filter((id) => !Object.hasOwn(licenseUrls, id))
    .map((id) => ({
      code: "custom" as const,
      path: ["license"],
      message: `${project.id}: "${id}" has no URL in src/data/license-urls.json; add it there or give \`licenseUrl\``,
    }));
}

const projectsSchema = z.object({
  type: z.literal("projects"),
  projects: z
    .array(
      ProjectEntry.superRefine((project, ctx) => {
        if (
          project.runtimePlatform !== undefined &&
          project.schemaType !== "SoftwareSourceCode"
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["runtimePlatform"],
            message: `${project.id}: \`runtimePlatform\` is a SoftwareSourceCode property; schemaType is "${project.schemaType}"`,
          });
        }
        for (const issue of licenseIssues(project)) ctx.addIssue(issue);
        // Only a project in development may lack a public repository or a
        // license: every other status renders both, in the card, the JSON-LD
        // node and projects.json, and an empty one would publish "undefined".
        if (project.status === "upcoming") return;
        for (const field of ["repo", "license"] as const) {
          if (project[field] === undefined) {
            ctx.addIssue({
              code: "custom",
              path: [field],
              message: `${project.id}: \`${field}\` is required for status "${project.status}"; only "upcoming" projects may omit it`,
            });
          }
        }
      }),
    )
    .min(1),
});

/**
 * One hand-picked upstream contribution shown as a "Highlight" card on
 * /projects/contributions/ (up to 8, authored order; the first two are the
 * lead cards). See `plan/projects-ghchronicle/destacadas.md` for
 * how these were chosen and verified (merged, released where applicable, no
 * pending-disclosure security content).
 */
const ContributionsFeatured = z.object({
  /**
   * `owner/repo` full name, e.g. `"TriliumNext/Trilium"`; for GitLab, the
   * project's full path, which may be nested (`"gitlab-org/api/client-go"`).
   */
  repo: z.string().regex(/^[\w.-]+(\/[\w.-]+)+$/, "owner/repo"),
  /** PR/issue number, or a GitLab merge request's `iid`. */
  number: z.number().int().positive(),
  /** A GitLab merge request is `pull_request`. */
  kind: z.enum(["pull_request", "issue"]),
  /** Where the item lives; decides its URL (`/pull/N` or `/-/merge_requests/N`). */
  platform: z.enum(["github", "gitlab"]).default("github"),
  /**
   * Every PR/MR this highlight stands for, in the same repository, when it
   * covers more than one (the MCP Go SDK entry names five); its size line
   * sums them. Defaults to `[number]`.
   */
  numbers: z.array(z.number().int().positive()).min(1).optional(),
  /**
   * The PRs/MRs shown as reference chips on the card, a subset of `numbers`
   * that shows the range of a series. Defaults to the first five of
   * `numbers`.
   */
  refs: z.array(z.number().int().positive()).min(1).optional(),
  /** The area of the work, one to three words ("Firmware", "Commit signing"). */
  domain: LocalizedString.optional(),
  /** What was done, as the card's title; the `repo #n` chips stay below it. */
  headline: LocalizedString.optional(),
  /** Language-neutral technical terms shown on the two lead cards. */
  tags: z.array(z.string()).default([]),
  /** One-line "why this matters", never a restatement of the PR title. */
  why: LocalizedString,
});

/**
 * Curation data for the "Contributions to other projects" block on
 * /projects/ and the /projects/contributions/ subpage. Read by
 * `scripts/ghc/build-data.mjs` (build-time lists) and
 * `scripts/ghc/write-summary.mjs` (the live "projects" fold, for
 * `PRJ_CODE_UPSTREAMS`). See `plan/projects-ghchronicle/PLAN.md` section
 * 7.6. Never consumed by a page directly: both scripts read this collection
 * via `getCollection("profile")` and re-shape it into their own JSON output.
 */
const contributionsSchema = z.object({
  type: z.literal("contributions"),
  /**
   * `owner/repo` full names classified as packaging/distribution rather than
   * code or docs (winget manifest bumps, awesome-list entries, registry
   * listings for the account's OWN projects). Drives the
   * "code & docs" vs. "packaging & listings" split (`datos.md` idea 1).
   */
  listingRepos: z
    .array(z.string().regex(/^[\w.-]+\/[\w.-]+$/, "owner/repo"))
    .min(1),
  /**
   * `owner/repo#number` identifiers whose TITLE and URL must never render in
   * the build-time ledger or subpage: a false security claim
   * (ARM-software/MDK-Middleware#131), a declined report
   * (openobserve/openobserve#14252), or an account-admin request that is not
   * a contribution (pypi/support#12078). The live SUMMARY counts (which must
   * match GitHub's own public search results) are computed straight from
   * ghchronicle and are NOT affected by this list; only the detailed,
   * per-item listing is.
   */
  exclude: z
    .array(
      z
        .string()
        .regex(/^[\w.-]+(\/[\w.-]+)+[#!]\d+$/, "owner/repo#number or path!iid"),
    )
    .default([]),
  /**
   * `owner/repo` → display name, for folding sibling repos of the same
   * upstream project into one entity (`henrygd/beszel-docs` folds into
   * "Beszel") and for giving an org-scoped series a readable name
   * (`modelcontextprotocol/go-sdk` → "MCP Go SDK"). A repo absent from this
   * map displays under its bare repo name (`acmesh-official/acme.sh` →
   * "acme.sh"), without the owner, and is also renamed here when that
   * segment is generic or names something else (`gitlab-org/cli` → "GitLab
   * CLI (glab)"). A project is a repository plus the siblings folded into
   * it; this is also how `PRJ_CODE_UPSTREAMS` counts distinct PROJECTS
   * rather than distinct repos.
   */
  displayName: z.record(z.string(), z.string()).default({}),
  /**
   * Display name → the `owner/repo` (or GitLab path) that stands for a folded
   * project, when the merge count alone picks the wrong one (Beszel: one
   * merge in the code repo, one in the docs repo). Read by
   * `pickPrimaryRepo()` in `scripts/ghc/contributions-yaml.mjs`.
   */
  canonicalRepo: z
    .record(z.string(), z.string().regex(/^[\w.-]+(\/[\w.-]+)+$/, "owner/repo"))
    .default({}),
  /**
   * Display name → the language shown for that project on the subpage,
   * replacing the main language GitHub or GitLab detects for its repository
   * when that does not describe the work contributed; `null` hides it.
   */
  language: z.record(z.string(), z.string().min(1).nullable()).default({}),
  /**
   * Display name → a shorter name the "Contributed to" strip on /projects/
   * prints on narrow screens only; desktop and screen readers keep the full
   * name.
   */
  shortName: z.record(z.string(), z.string().min(1)).default({}),
  featured: z.array(ContributionsFeatured).min(1).max(8),
  /**
   * Accepted answers that lead the list on /projects/contributions/, in this
   * order, with their question's title beside them; the rest stay chips.
   * At most six, picked by the author. An entry matching no accepted answer
   * is dropped with a warning (src/components/projects/answers-lead.ts).
   */
  answersLead: z
    .array(z.object({ repo: z.string(), number: z.number().int() }))
    .max(6)
    .default([]),
  /**
   * GitLab.com account whose authored merge requests and issues are added to
   * the GitHub ones. `excludeNamespaces` are the owner's own top-level
   * namespaces (mirrors of his GitHub repositories), never counted as
   * contributions to someone else's project. `hideAchievements` lists the
   * GitLab achievements the author chose not to show.
   */
  gitlab: z
    .object({
      username: z.string().regex(/^[\w.-]+$/),
      userId: z.number().int().positive(),
      excludeNamespaces: z.array(z.string()).default([]),
      /**
       * GitLab achievement ids (`gitlab-<slugged name>`) never shown: dropped
       * when the GitLab part is collected or read from the fixture.
       */
      hideAchievements: z
        .array(z.string().regex(/^gitlab-[a-z0-9-]+$/, "gitlab-<slug>"))
        .default([]),
    })
    .optional(),
  /**
   * Title-matching regex source strings (JS `RegExp`, case-insensitive):
   * titles that would otherwise be hidden by the default
   * `/security|CVE|vulnerab/i` filter but are explicitly cleared to show
   * (merged, released, no pending disclosure). Empty by default: nothing is
   * allow-listed until reviewed. See PLAN.md 8.2 #10.
   */
  securityTitleAllow: z.array(z.string()).default([]),
  /**
   * The second tier under the highlights: one PR/MR each, with a one-line
   * `why` (no headline, domain or tags).
   */
  alsoNotable: z.array(ContributionsFeatured).default([]),
});

const profile = defineCollection({
  loader: glob({
    pattern: "**/*.yaml",
    base: "./src/content/profile",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.discriminatedUnion("type", [
    aboutSchema,
    usesSchema,
    projectsSchema,
    contributionsSchema,
  ]),
});

/**
 * Standalone prose pages whose content is a document rather than data.
 *
 * `/privacy/` is the first: 32 translation keys holding paragraphs, which is
 * the wrong shape for prose in two ways. Editing a policy meant editing a
 * string table, and the page's `dateModified` had to be derived from the whole
 * `common.ts` bundle, so an unrelated UI translation restamped the privacy
 * policy as modified, an over-trigger the component's own comment documented.
 * As MDX the copy is a document, the date comes from the document, and the
 * markdown twin falls out of the same converter every post already uses.
 *
 * Pages whose content is STRUCTURED (projects, uses, about) deliberately stay
 * in YAML: their fields feed JSON-LD (schemaType, sameAs, Wikidata Q-ids),
 * and prose cannot carry a Q-id.
 */
const pages = defineCollection({
  loader: glob({
    pattern: "**/*.mdx",
    base: "./src/content/pages",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.object({
    title: z.string(),
    /** Meta description; the SEO tests cap this at 155 characters. */
    description: z.string().max(155),
    /** Small label above the H1. */
    kicker: z.string(),
    /** The visible H1, which differs from the `title` used in metadata. */
    heading: z.string(),
    lang: z.enum(["en", "es"]),
  }),
});

/**
 * Question-and-answer pairs for the pages that have no frontmatter of their
 * own: home, the profile pages, the CV, the homelab, the publications, the
 * feeds and the two documents. Posts and tools carry `faq` in their own
 * frontmatter; until GEO audit #8 these twenty pages had no citable pair at
 * all, and no answer engine fetched their twins.
 *
 * One file per locale, keyed by locale-stripped path. `visible` decides
 * whether the page renders the section; the twin and the FAQPage node are
 * emitted either way. `@utils/page-faq` is the only reader.
 */
const page_faq = defineCollection({
  loader: glob({
    pattern: "*.yaml",
    base: "./src/content/page_faq",
    generateId: ({ entry }) => stripExtension(entry),
  }),
  schema: z.object({
    locale: z.enum(["en", "es"]),
    pages: z.array(
      z.object({
        /** Locale-stripped path with both slashes, e.g. `/about/`. */
        path: z.string().regex(/^\/(?:[a-z0-9-]+\/)*$/),
        visible: z.boolean(),
        items: z
          .array(
            z.object({
              question: z.string().min(1),
              answer: z.string().min(1),
              /**
               * Phrases of the answer that link somewhere, each by its first
               * occurrence (`@utils/linked-text`). The visible section and
               * the twin render them; the FAQPage node keeps the answer as
               * plain text. A phrase the answer does not contain fails the
               * build.
               */
              links: z
                .array(z.object({ text: z.string().min(1), href: z.url() }))
                .min(1)
                .optional(),
            }),
          )
          .min(1),
      }),
    ),
  }),
});

export const collections = {
  posts,
  site_config,
  cv,
  publications_data,
  tools,
  profile,
  pages,
  page_faq,
};
