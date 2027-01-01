/**
 * Open-source project entities.
 *
 * Loads `src/content/profile/projects.yaml` and turns it into (a) the data the
 * /projects/ page renders and (b) the JSON-LD nodes that attach those projects
 * to the canonical `https://jmrp.io/#person` entity.
 *
 * ── Why the graph is shaped this way ─────────────────────────────────────
 * schema.org has no forward property for "works this Person made": the
 * vocabulary only defines the reverse edge (`CreativeWork.author/creator/
 * maintainer` → Person). So the authoritative link lives on the software
 * nodes, which each carry all three, and the Person carries `owns` with bare
 * `@id` references so the relation is also traversable from the identity side
 * without duplicating the software descriptions on every page. `owns` is the
 * closest Person→Thing property in the vocabulary (schema-dts types its range
 * as `Thing`), and it is deliberately reference-only: the full nodes are
 * emitted once, on /projects/.
 *
 * Five of these projects already publish their own `#software` node from their
 * documentation site, using this exact @id and `author: { @id: #person }`.
 * Emitting a matching node here is a merge, not a duplicate, which is why the
 * YAML requires `name`/`summary.en` to match those sites verbatim.
 */
import licenseUrls from "@data/license-urls.json";
import { localizedValues, PERSON_ID } from "@utils/person";
import {
  getSeriesForProject,
  getSeriesPosts,
  type Series,
} from "@utils/series";
import { getSiteUrl } from "@utils/site";
import { wikidataEntityUri, wikidataLabel } from "@utils/wikidata";
import { getCollection, getEntry } from "astro:content";
import type {
  Organization,
  SoftwareApplication,
  SoftwareSourceCode,
  Text,
  Thing,
} from "schema-dts";

import {
  projectLicenses as licensesOf,
  projectLicenseValue,
} from "../../scripts/utils/license-expression.mjs";
import { softwareId as softwareIdRule } from "../../scripts/utils/software-id.mjs";
import { type LanguageTaggedValue, SCHOOL_IDS } from "./person";

/** A Wikidata-grounded subject of a project. */
export interface ProjectTopic {
  name: string;
  wikidata: string;
}

/** Lifecycle of a project; see `status` in the content schema. */
export type ProjectStatus = "active" | "upcoming" | "archived";

/** One project as authored in `projects.yaml`. */
export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  schemaType: "SoftwareApplication" | "SoftwareSourceCode";
  applicationCategory?: string;
  applicationSubCategory?: string;
  /** Short editorial label ("Security · networking"). */
  kicker?: string;
  /** Platforms the software runs on; rendered on the card as "Runs on". */
  operatingSystem?: string;
  language: string;
  /**
   * One SPDX identifier, or identifiers joined by AND; absent only for an
   * `upcoming` project (the schema enforces it).
   */
  license?: string;
  /** The license URL(s) its own site states, when not the table's; see the schema. */
  licenseUrl?: string | string[];
  /** Absent only for an `upcoming` project, whose repository is private. */
  repo?: string;
  docs: string;
  docsEs?: string;
  /** The project's code reference, apart from `docs`; see the schema. */
  reference?: string;
  /** Main sections of the docs, linked on the card; see the schema. */
  sections?: ProjectSection[];
  /** Docs-site sitemap path relative to `docs`, when not `sitemap-index.xml`. */
  sitemap?: string;
  /** Page documenting a public running instance (see the schema for why it stays out of JSON-LD). */
  hosted?: string;
  hostedEs?: string;
  /** Raw callable MCP endpoint; presence marks the project as part of the fleet (see the schema). */
  endpoint?: string;
  /** Name in the official MCP Registry, emitted as a JSON-LD `identifier`. */
  registryId?: string;
  /** Third-party listings: rendered as card links AND folded into `sameAs`. */
  listings?: { label: string; url: string; icon: string }[];
  sameAs?: string[];
  /** Pages describing the running endpoint; `sameAs` of `<endpoint>#api`. */
  endpointSameAs?: string[];
  topics: ProjectTopic[];
  summary: { en: string; es: string };
  /** Shorter homepage-card copy; see the schema in content.config.ts. */
  cardSummary?: { en: string; es: string };
  /** One fact beside `summary`, for the card and the twin only. */
  note?: { en: string; es: string };
  /** Further names its own site gives it; see the schema. */
  alternateName?: string[];
  /** The one line that tells it apart; see the schema. */
  disambiguatingDescription?: { en: string; es: string };
  keywords?: { en: string; es: string };
  /** State `programmingLanguage` as a ComputerLanguage node; see the schema. */
  languageNode?: boolean;
  /** `person` states `#person` as `copyrightHolder`; see the schema. */
  copyrightHolder?: "person";
  /** Overrides the status default for `isAccessibleForFree`; see the schema. */
  isAccessibleForFree?: boolean;
  /** SoftwareSourceCode only: the runtime the code targets; see the schema. */
  runtimePlatform?: string;
  /** The publishing organization, embedded under its own @id; see the schema. */
  publisher?: ProjectPublisher;
}

/** One section of a project's documentation, as `projects.yaml` writes it. */
export interface ProjectSection {
  label: { en: string; es: string };
  url: string;
  urlEs?: string;
}

/** The organization that publishes a project, as `projects.yaml` writes it. */
export interface ProjectPublisher {
  id: string;
  name: string;
  url: string;
  logo?: string;
  founder?: "person";
  sameAs?: string[];
}

/** A post about a project, as the project's `subjectOf` names it. */
export interface ProjectArticle {
  "@type": "BlogPosting" | "TechArticle";
  "@id": string;
  url: string;
  headline: string;
  inLanguage: "en" | "es";
}

/**
 * Canonical license URLs per SPDX identifier. `SoftwareApplication.license`
 * takes a URL, and a stable, well-known one lets a consumer resolve the terms
 * without parsing an identifier string.
 */
const LICENSE_URLS = licenseUrls as Record<string, string>;

/**
 * A project's license as the shared `#software` node states it: the URL(s)
 * its own site states (`licenseUrl` in projects.yaml) when they differ from
 * the table, the table's otherwise. One identifier gives one URL, exactly as
 * before AND expressions were read; an AND expression gives the list. The
 * split is the one rule in `scripts/utils/license-expression.mjs`.
 *
 * @param project - The project, which must have a `license`.
 * @returns The license URL, or the URLs of an AND expression.
 * @throws {Error} When the project states no license.
 */
export const projectLicenseUrl = (
  project: Pick<Project, "license" | "licenseUrl">,
): string | string[] => {
  if (project.license === undefined) {
    throw new Error("projectLicenseUrl: the project states no license");
  }
  return projectLicenseValue(
    { license: project.license, licenseUrl: project.licenseUrl },
    LICENSE_URLS,
  );
};

/**
 * Each identifier of a project's license with the URL that states it, in the
 * expression's order: what the card links, one link per identifier. Empty for
 * a project that states no license.
 *
 * @param project - The project.
 * @returns One `{ id, url }` per identifier.
 */
export const projectLicenses = (
  project: Pick<Project, "license" | "licenseUrl">,
): { id: string; url: string }[] =>
  project.license === undefined
    ? []
    : licensesOf(
        { license: project.license, licenseUrl: project.licenseUrl },
        LICENSE_URLS,
      );

/**
 * The @id every project's software entity is published under: the GitHub
 * repository URL plus a `#software` fragment, or, for a project whose
 * repository is not public yet, its documentation URL plus the same fragment.
 * This is NOT a fetchable link; it is the shared identifier that lets jmrp.io
 * and each project's own docs site describe the same node.
 *
 * The rule itself lives in `scripts/utils/software-id.mjs`, the one module the
 * Node scripts that emit the same @ids (`build-identity.mjs`,
 * `check-software-drift.mjs`) can import too; see it for why each form.
 *
 * @param project - The project (or its repo name).
 * @returns The canonical `#software` @id.
 */
export const softwareId = (project: Project | string): string =>
  softwareIdRule(project);

/**
 * The project a series documents, resolved from its `project` id.
 *
 * Lives here rather than in `@utils/series`, which must stay free of
 * `astro:content` because the sitemap integration imports it from the Astro
 * config, where that module does not exist.
 *
 * @param series - The series definition.
 * @returns The project, or `undefined` for a series about no single program.
 * @throws When the series names a project `projects.yaml` does not have: a
 *   typo there would silently drop the series' `about` and card links.
 */
export async function getSeriesProject(
  series: Pick<Series, "slug" | "project">,
): Promise<Project | undefined> {
  if (!series.project) return undefined;
  const project = (await getProjects()).find((p) => p.id === series.project);
  if (!project)
    throw new Error(
      `Series "${series.slug}" names project "${series.project}", which projects.yaml does not list`,
    );
  return project;
}

/**
 * The `#software` @id a series is about, through the same {@link softwareId}
 * rule the project's own node uses, so the two cannot name different nodes.
 *
 * @param series - The series definition.
 * @returns The @id, or `undefined` for a series about no single program.
 */
export async function seriesSoftwareId(
  series: Pick<Series, "slug" | "project">,
): Promise<string | undefined> {
  const project = await getSeriesProject(series);
  return project && softwareId(project);
}

/**
 * Localized page for a project's public running instance, or `undefined` when
 * it has none.
 *
 * Lives here rather than in a page because two surfaces render the same link
 * (/projects/ and the featured cards on /about/), and a second copy of the
 * `hostedEs` fallback is exactly the shape that drifts between locales.
 * Returns the PAGE, never the raw endpoint: the MCP endpoints answer 405 to
 * the GET a browser sends (see the `hosted` field docs in content.config.ts).
 *
 * @param project - The project as authored in `projects.yaml`.
 * @param locale - Current locale; only `es` has a separate page today.
 * @returns The documentation page URL for the running instance, if any.
 */
export const hostedHref = (
  project: Project,
  locale: string,
): string | undefined =>
  locale === "es" && project.hostedEs ? project.hostedEs : project.hosted;

/**
 * The project's own site in a locale: `docsEs` on a Spanish page when the
 * project has one, `docs` otherwise. The series hub links it straight, not
 * through the /docs/<id>/ alias, which answers 301 (it stays for links
 * already published).
 *
 * @param project - The project as authored in `projects.yaml`.
 * @param locale - Current locale.
 * @returns The site URL.
 */
export const projectSiteHref = (project: Project, locale: string): string =>
  locale === "es" && project.docsEs ? project.docsEs : project.docs;

/**
 * The project's documentation sections in a locale, each with the page of
 * that locale. One rule for the card and its markdown twin.
 *
 * @param project - The project as authored in `projects.yaml`.
 * @param locale - Current locale.
 * @returns Label and URL of each section, in the authored order.
 */
export const projectSections = (
  project: Project,
  locale: "en" | "es",
): { label: string; href: string }[] =>
  (project.sections ?? []).map(({ label, url, urlEs }) => ({
    label: label[locale],
    href: locale === "es" && urlEs ? urlEs : url,
  }));

/**
 * Splits prose at the first place it names a site the way copy writes it,
 * host plus any path below the root ("kleidos.dev", "kleidos.dev/es/"), so
 * the page and its markdown twin can make that name a link to the site.
 *
 * @param text - The prose.
 * @param href - The site URL.
 * @returns The text around the name and the name, or `undefined` when the
 *   prose does not name the site.
 */
export function splitAtSiteName(
  text: string,
  href: string,
): { before: string; name: string; after: string } | undefined {
  const url = new URL(href);
  const name = url.host + (url.pathname === "/" ? "" : url.pathname);
  const at = text.indexOf(name);
  if (at === -1) return undefined;
  return {
    before: text.slice(0, at),
    name,
    after: text.slice(at + name.length),
  };
}

/** Reads and validates the projects document from the content collection. */
export async function getProjects(): Promise<Project[]> {
  const entry = await getEntry("profile", "projects");
  if (!entry) throw new Error("Missing content: profile/projects.yaml");
  if (entry.data.type !== "projects")
    throw new Error("profile/projects.yaml is not type: projects");
  return entry.data.projects;
}

/** A project narrowed to the MCP fleet (its `endpoint` is present). */
export type McpServer = Project & { endpoint: string };

/**
 * The self-hosted MCP fleet, in YAML order: every project that declares a
 * callable `endpoint`. Single source for BaseHead's `owns` @ids, the
 * /homelab/ MCP card and llms.txt; a new server only edits `projects.yaml`
 * (`scripts/ci/build-identity.mjs` reads the same field from the raw YAML).
 */
export async function getMcpServers(): Promise<McpServer[]> {
  return (await getProjects()).filter(
    (project): project is McpServer => typeof project.endpoint === "string",
  );
}

/**
 * The @id of a deployed MCP endpoint's `[WebAPI, SoftwareApplication]` node,
 * canonically published by mcp.jmrp.io (which points back to `#person` via
 * `provider`/`author`). NOT a fetchable link: the shared identifier both
 * sites describe the same node under.
 *
 * @param server - The fleet member (or its raw endpoint URL).
 * @returns The canonical `#api` @id.
 */
export const mcpApiId = (server: McpServer | string): string =>
  `${typeof server === "string" ? server : server.endpoint}#api`;

/**
 * Wikidata's canonical entity concept URI uses a plain, non-secure scheme by
 * design: it is the standard Linked Data identifier, not a fetchable link.
 * Mirrors the treatment of `knowsAbout` in BaseHead.astro.
 *
 * @param topic - The topic to express as a schema.org Thing.
 * @returns A `Thing` node identified by its Wikidata entity URI.
 */
/**
 * The platforms of a comma-joined `operatingSystem` value: a list when there
 * are several, the single name otherwise.
 *
 * @param value - "Linux, macOS, Windows".
 * @returns ["Linux", "macOS", "Windows"].
 */
const operatingSystems = (value: string): string | string[] => {
  const names = value
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return names.length > 1 ? names : (names[0] ?? value);
};

/** The `@id`s the canonical Person node already types as universities. */
const ALUMNI_IDS = SCHOOL_IDS;

const topicThing = (topic: ProjectTopic): Thing | { "@id": string } => {
  const id = wikidataEntityUri(topic.wikidata);
  // An entity the canonical Person node already describes with a richer type
  // (the universities under `alumniOf` are EducationalOrganization) is
  // referenced, not restated: a second node with the same `@id` and `@type:
  // Thing` gave the University of Alicante two types in one graph (GEO audit
  // #9, LOW).
  if (ALUMNI_IDS.has(id)) return { "@id": id };
  return {
    "@type": "Thing",
    // The chip on /projects/ keeps the authored spelling; the graph publishes
    // Wikidata's own label so this `@id` agrees with the same `@id` emitted
    // from post topics and from #person.knowsAbout.
    name: wikidataLabel(topic.wikidata, topic.name),
    "@id": id,
  };
};

/**
 * The MCP servers' entry in the official registry, as a resolvable URL.
 *
 * `registryId` was authored for the publishing pipeline and never reached the
 * graph, so the registry the protocol itself considers canonical, and the one
 * every derived directory (Glama, mcp.so, PulseMCP) reads from, was the one
 * alias the servers did not declare.
 *
 * `/versions` is the per-server resource: the registry has no `/v0/servers/
 * {name}` path (that 404s) and no human-facing page per server, and the search
 * endpoint is a query, not a permalink. This one returns the server's whole
 * version history in a single response (verified against both servers, 57 and
 * 22 entries, with no pagination to walk).
 *
 * @param registryId - The `io.github.owner/name` id, when the project has one.
 * @returns A one-element array with the URL, or empty when it has no id.
 */
function registryAlias(registryId: string | undefined): string[] {
  if (!registryId) return [];
  return [
    `https://registry.modelcontextprotocol.io/v0/servers/${encodeURIComponent(registryId)}/versions`,
  ];
}

/**
 * The posts of the series that documents a project, in both languages, for
 * the project node's `subjectOf`: the inverse of the `about` each of those
 * posts states, so the project and its articles point at each other.
 * kleidos.dev lists the same six on its own node for the same @id. Series
 * order, the English post before its Spanish translation; each names the @id
 * and URL of the post's own article node, and its headline and type.
 *
 * @param project - The project.
 * @returns The articles, or an empty list when no series documents it.
 */
export async function projectArticles(
  project: Project,
): Promise<ProjectArticle[]> {
  const series = getSeriesForProject(project.id);
  if (!series) return [];
  const posts = await getCollection("posts", ({ data }) => !data.draft);
  const byLocale = (["en", "es"] as const).map((lang) =>
    getSeriesPosts(
      series,
      posts.filter((post) => post.data.lang === lang),
    ).map((post) => {
      const url = new URL(
        `${lang === "es" ? "/es" : ""}/blog/${post.data.slug}/`,
        getSiteUrl(),
      ).href;
      return {
        "@type": post.data.articleType,
        "@id": `${url}#article`,
        url,
        headline: post.data.title,
        inLanguage: lang,
      } satisfies ProjectArticle;
    }),
  );
  const [en, es] = byLocale;
  return en.flatMap((article, index) =>
    es[index] ? [article, es[index]] : [article],
  );
}

/**
 * The organization that publishes a project, embedded whole under its own
 * @id, in the shape its own site gives it, so the two documents that state
 * the shared `#software` node describe its publisher the same way.
 *
 * @param publisher - The organization as `projects.yaml` writes it.
 * @returns The `Organization` node.
 */
function publisherNode(publisher: ProjectPublisher): Organization {
  return {
    "@type": "Organization",
    "@id": publisher.id,
    name: publisher.name,
    url: publisher.url,
    ...(publisher.logo && { logo: publisher.logo }),
    ...(publisher.founder === "person" && { founder: { "@id": PERSON_ID } }),
    ...(publisher.sameAs && { sameAs: publisher.sameAs }),
  } satisfies Organization;
}

/**
 * The URLs a project's node states as `sameAs`.
 *
 * The docs URL is an identity alias only when it is a separate site.
 * Projects without one point `docs` at the repo README anchor, which is
 * just `url` with a fragment, not a distinct page worth aliasing.
 * A listing is a `sameAs` that also gets rendered, so they are folded in here
 * rather than authored twice: one URL, one place to change it.
 * A project with no public repository has its docs as `url` itself, so
 * repeating them as an alias would state the same URL twice.
 *
 * @param project - The project to describe.
 * @returns The aliases, possibly none.
 */
function projectAliases(project: Project): string[] {
  const docsIsAlias =
    project.repo !== undefined && !project.docs.startsWith(`${project.repo}#`);
  return [
    ...(docsIsAlias ? [project.docs] : []),
    ...(project.listings ?? []).map((l) => l.url),
    ...registryAlias(project.registryId),
    ...(project.sameAs ?? []),
  ];
}

/**
 * The naming and descriptive properties of a project's node, in the order
 * the node states them: `alternateName`, `description`,
 * `disambiguatingDescription` and `keywords`, each optional one only when the
 * project has it.
 *
 * @param project - The project to describe.
 * @returns The properties to spread into the node.
 */
function describingProperties(project: Project) {
  return {
    ...(project.alternateName && { alternateName: project.alternateName }),
    description: localizedValues(project.summary),
    ...(project.disambiguatingDescription && {
      disambiguatingDescription: localizedValues(
        project.disambiguatingDescription,
      ),
    }),
    ...(project.keywords && { keywords: localizedValues(project.keywords) }),
  };
}

/**
 * Whether a project's node states `isAccessibleForFree`, and its
 * `creativeWorkStatus`.
 *
 * Released software is free to use and says so twice (`isAccessibleForFree`
 * here, a zero-price `Offer` on SoftwareApplication). A project in
 * development has nothing to download yet, so by default it claims
 * neither; when its own site states `isAccessibleForFree` on the shared
 * node (Kleidos), projects.yaml says so too, and the `Offer` still waits
 * for a release.
 *
 * `archived` lived only in projects.json and the twin; the graph said
 * nothing, so a reader of the node could not tell a maintained project
 * from one frozen years ago. creativeWorkStatus is schema.org's lifecycle
 * property on every CreativeWork, SoftwareApplication included (Text in
 * the pinned vocabulary). An upcoming project states its status the same
 * way, in the words its card shows.
 *
 * @param project - The project to describe.
 * @param released - Whether the project has shipped a release.
 * @returns The properties to spread into the node.
 */
function lifecycleProperties(project: Project, released: boolean) {
  const accessibleForFree =
    project.isAccessibleForFree ?? (released ? true : undefined);
  return {
    ...(accessibleForFree !== undefined && {
      isAccessibleForFree: accessibleForFree,
    }),
    ...(project.status === "archived" && { creativeWorkStatus: "Archived" }),
    // Language-tagged, as kleidos.dev states it on the shared #software node:
    // a plain string here made the two documents publish different values for
    // one @id (GEO audit #13, B10).
    ...(project.status === "upcoming" && {
      // schema-dts's Text does not model language-tagged objects, which
      // JSON-LD allows: the same satisfies-then-cast as `bilingual` in CVPage.
      creativeWorkStatus: [
        { "@value": "In development", "@language": "en" },
        { "@value": "En desarrollo", "@language": "es" },
      ] satisfies LanguageTaggedValue[] as unknown as Text,
    }),
  };
}

/**
 * The properties only a `SoftwareApplication` node states.
 *
 * `operatingSystem` holds the platforms the card shows as "Runs on" (not the
 * CI matrix, which is the maintenance table's "CI on" column and usually
 * narrower). projects.yaml writes them as one comma-joined string; the graph
 * states each one, as a list when there is more than one. The docs sites and
 * public/identity/projects.json keep the string, and the merged values agree.
 *
 * @param project - The project to describe.
 * @param released - Whether the project has shipped a release, which is
 *   what earns it the zero-price `Offer`.
 * @returns The properties to spread into the node.
 */
function applicationProperties(project: Project, released: boolean) {
  return {
    ...(project.applicationCategory && {
      applicationCategory: project.applicationCategory,
    }),
    ...(project.applicationSubCategory && {
      applicationSubCategory: project.applicationSubCategory,
    }),
    ...(project.operatingSystem && {
      operatingSystem: operatingSystems(project.operatingSystem),
    }),
    ...(released && {
      offers: {
        "@type": "Offer" as const,
        price: "0",
        priceCurrency: "USD",
      },
    }),
  };
}

/**
 * Builds the JSON-LD node for one project.
 *
 * `description` is the summary as two language-tagged literals, the same
 * pair on both locales: the software entity is language-neutral and shares
 * its @id with the project's own site, so a per-locale description would
 * fork the node's canonical value. `disambiguatingDescription` and
 * `keywords`, when the project has them, take the same form.
 *
 * The return type is the structural `Record` that `BaseLayout`'s `schema` prop
 * takes; Schema.org correctness is still enforced by the `satisfies` clauses
 * below, which is where schema-dts does its checking.
 *
 * @param project - The project to describe.
 * @param articles - The posts about it (see {@link projectArticles}).
 * @returns A `SoftwareApplication` or `SoftwareSourceCode` node.
 */
export function buildProjectSchema(
  project: Project,
  articles: readonly ProjectArticle[] = [],
): Record<string, unknown> {
  const personRef = { "@id": PERSON_ID };
  const [about, ...mentions] = project.topics;
  const aliases = projectAliases(project);
  const released = project.status !== "upcoming";

  const shared = {
    "@id": softwareId(project),
    name: project.name,
    ...describingProperties(project),
    // A project whose repository is still private is reachable only through
    // its documentation, so that is its `url`, and it states no
    // `codeRepository` at all rather than one nobody can open.
    url: project.repo ?? project.docs,
    ...(project.repo && { codeRepository: project.repo }),
    programmingLanguage: project.languageNode
      ? { "@type": "ComputerLanguage" as const, name: project.language }
      : project.language,
    ...(project.license && { license: projectLicenseUrl(project) }),
    ...(project.copyrightHolder === "person" && { copyrightHolder: personRef }),
    ...(project.publisher && { publisher: publisherNode(project.publisher) }),
    ...lifecycleProperties(project, released),
    author: personRef,
    creator: personRef,
    maintainer: personRef,
    about: topicThing(about),
    ...(mentions.length > 0 && { mentions: mentions.map(topicThing) }),
    ...((articles.length > 0 || project.reference) && {
      subjectOf: [
        ...articles,
        ...(project.reference
          ? [
              {
                "@type": "WebSite" as const,
                name: `${project.name} API reference`,
                url: project.reference,
                inLanguage: "en",
              },
            ]
          : []),
      ],
    }),
    ...(aliases.length > 0 && { sameAs: aliases }),
    // The MCP Registry publishes no page for a server, so its name cannot be a
    // `sameAs` URL: it is an identifier in a namespace, and PropertyValue is
    // how schema.org states one.
    ...(project.registryId && {
      identifier: {
        "@type": "PropertyValue" as const,
        propertyID: "MCP Registry",
        value: project.registryId,
      },
    }),
  };

  return project.schemaType === "SoftwareSourceCode"
    ? ({
        "@type": "SoftwareSourceCode",
        ...shared,
        ...(project.runtimePlatform && {
          runtimePlatform: project.runtimePlatform,
        }),
      } satisfies SoftwareSourceCode)
    : ({
        "@type": "SoftwareApplication",
        ...shared,
        ...applicationProperties(project, released),
      } satisfies SoftwareApplication);
}
