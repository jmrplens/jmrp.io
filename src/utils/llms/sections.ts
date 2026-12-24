/**
 * The bilingual section tables the llms.txt documents are built from.
 *
 * Data, not logic: each entry is one page's title and prose in both languages,
 * written by hand. They live apart from `@utils/llms` for two reasons. The
 * shape `{ en: {...}, es: {...} }` repeats once per entry by construction, so
 * a copy-paste detector reads a hand-written bilingual table as duplication,
 * the same reason `src/i18n/translations/**` is already excluded from CPD.
 * Keeping them here means that exclusion can name this file precisely, and the
 * renderers in `@utils/llms` stay under the detector where they belong.
 *
 * @module
 */
// cspell:locale es,en: half of every entry is Spanish by design.

/**
 * Stands in for the lines that list the projects themselves. `llms.ts`
 * replaces it with one line per locale built from `projects.yaml` (every
 * active project, as "id (summary, language)") plus the hosted MCP servers.
 *
 * Those lines were written by hand here and drifted the way copies do: two
 * shipped projects (ghchronicle, mikroscope) and portainer-mcp never reached
 * the list, and TFG-TFM_EPS was credited to the wrong university.
 */
export const PROJECT_ROSTER = "{{project-roster}}";

/**
 * Stands for the date of the contributions snapshot inside a
 * {@link PROFILE_SECTIONS} line; `buildProfileSections` substitutes the
 * dataset's `asOf`, formatted per locale exactly as the subpage prints it
 * ("Snapshot as of ..."). It was a hand-maintained constant, and it fell a
 * day behind the page on the first daily rebuild (production audit
 * 2026-09-27, N5). llms-full.txt is still a build-time digest, never live
 * tokens (`PRJ_*` is forbidden here, `check-projects-ssr.mjs`): the date
 * moves with each rebuild because the dataset does.
 */
export const CONTRIBUTIONS_DATE = "{{contributions-date}}";

/**
 * Stands for the absolute, localized URL of /projects/contributions/ inside
 * a {@link PROFILE_SECTIONS} line; `buildProfileSections` substitutes it.
 * The lines used to print the bare path, relative to nothing once the
 * document is read away from the site, and English in the Spanish section.
 */
export const CONTRIBUTIONS_URL = "{{contributions-url}}";

/**
 * Site sections that `llms.txt` advertises under "## Sections" but that
 * `llms-full.txt` used to omit entirely.
 *
 * The index promised Homelab, Projects, Uses and Privacy; the full document
 * expanded only About, Blog, Tools, CV and Publications, so a model that
 * followed the index into the full file found nothing for four of them,
 * including /privacy/, which carries some of the most quotable prose on the
 * site because its claims are falsifiable rather than promotional.
 *
 * The home page and /about/ were the last two gaps, and the worst of them:
 * /about/ is the author-entity page (the one a model reads to answer who
 * this person is) and neither it nor its twin appeared anywhere in the full
 * document, in either language.
 *
 * Written as standing facts rather than generated from the pages: /homelab/'s
 * figures are live metrics that would be stale the moment they were written
 * into a static document, and stating a number here that the page no longer
 * shows would be worse than stating none.
 */
export const PROFILE_SECTIONS: {
  url: string;
  en: { title: string; lines: string[] };
  es: { title: string; lines: string[] };
}[] = [
  {
    url: "/",
    en: {
      title: "Home",
      lines: [
        "Orientation page: who the author is, and where everything on the site lives. Its markdown twin is a map, every section with its own twin listed beside it, so an agent can reach the whole site in markdown without parsing one page of HTML.",
      ],
    },
    es: {
      title: "Inicio",
      lines: [
        "Página de orientación: quién es el autor y dónde vive cada cosa del sitio. Su gemelo markdown es un mapa, cada sección con su propio gemelo al lado, así que un agente alcanza el sitio entero en markdown sin analizar una sola página de HTML.",
      ],
    },
  },
  {
    url: "/about/",
    en: {
      title: "About",
      lines: [
        "The author-entity page: biography, what he builds and writes about, the featured open-source projects with their technologies and metrics, education, and the editorial & corrections policy that every post's AI-assistance disclosure links to.",
        "This is the page to read to answer who José Manuel Requena Plens is or what he builds; the canonical Person node it anchors is published separately at /identity/person.jsonld.",
      ],
    },
    es: {
      title: "Sobre mí",
      lines: [
        "La página de entidad del autor: biografía, qué construye y sobre qué escribe, los proyectos open source destacados con sus tecnologías y métricas, la formación y la política editorial y de correcciones a la que enlaza la nota de asistencia por IA de cada entrada.",
        "Es la página que hay que leer para responder quién es José Manuel Requena Plens o qué construye; el nodo Person canónico que ancla se publica aparte en /identity/person.jsonld.",
      ],
    },
  },
  {
    url: "/projects/",
    en: {
      title: "Projects",
      lines: [
        "Open-source software authored and maintained by the author, each entry listing language and documentation site, plus license and source repository once released.",
        PROJECT_ROSTER,
        `As of ${CONTRIBUTIONS_DATE}, the page also names code and documentation the author contributed to projects he does not maintain on GitHub and GitLab: merged pull and merge requests, and those under review. The full ledger, grouped by project, is at ${CONTRIBUTIONS_URL}.`,
      ],
    },
    es: {
      title: "Proyectos",
      lines: [
        "Software de código abierto escrito y mantenido por el autor; cada entrada indica lenguaje y sitio de documentación y, una vez publicado, licencia y repositorio de código.",
        PROJECT_ROSTER,
        `A fecha de ${CONTRIBUTIONS_DATE}, la página también recoge código y documentación que el autor ha aportado a proyectos que no mantiene en GitHub y GitLab: pull requests y merge requests fusionadas y en revisión. El libro completo, agrupado por proyecto, está en ${CONTRIBUTIONS_URL}.`,
      ],
    },
  },
  {
    url: "/projects/contributions/",
    en: {
      title: "Open-source contributions",
      lines: [
        `A build-time snapshot (${CONTRIBUTIONS_DATE}) of the author's work on GitHub and GitLab projects he does not maintain: code and documentation pull and merge requests grouped by project, the security advisories and issues he reported, achievements on GitHub and GitLab, and accepted GitHub Discussions answers. The figures come from the author's own GitHub collector (ghchronicle) and the GitLab API, and every pull request, merge request, published advisory and accepted answer listed links to its source, except the rows marked 'Details withheld'; the issues are given as counts per project. Full page: ${CONTRIBUTIONS_URL}`,
      ],
    },
    es: {
      title: "Aportaciones open source",
      lines: [
        `Instantánea del build (${CONTRIBUTIONS_DATE}) del trabajo del autor en proyectos de GitHub y GitLab que no mantiene: pull requests y merge requests de código y documentación agrupadas por proyecto, los avisos de seguridad y las issues que ha reportado, logros en GitHub y GitLab y respuestas aceptadas en GitHub Discussions. Las cifras salen del recolector de GitHub del propio autor (ghchronicle) y de la API de GitLab, y cada pull request, merge request, aviso publicado y respuesta aceptada de la lista enlaza a su origen, salvo las filas marcadas como «Detalles no publicados»; las issues se dan como recuentos por proyecto. Página completa: ${CONTRIBUTIONS_URL}`,
      ],
    },
  },
  {
    url: "/homelab/",
    en: {
      title: "Homelab",
      lines: [
        "Self-hosted infrastructure run by the author on his own hardware and connections, with live metrics on the page.",
        "Services include a Mastodon instance (mstdn.jmrp.io), a Matrix homeserver, an AT Protocol PDS, Home Assistant, Immich, Jellyfin, and monitoring.",
        "Model Context Protocol servers are published at mcp.jmrp.io, running on the same infrastructure: libgen (no credentials) and gitlab (per-request token).",
        "Tor: three nodes, a bridge in Alicante running obfs4 and WebTunnel, and two middle relays on IONOS VPS instances, one in London and one in Madrid.",
        "Security pipeline: a MikroTik honeypot and nginx pattern matching feed CrowdSec, which drives bouncers on the router and the web tier.",
      ],
    },
    es: {
      title: "Homelab",
      lines: [
        "Infraestructura autoalojada que el autor opera sobre su propio hardware y sus propias conexiones, con métricas en tiempo real en la página.",
        "Entre los servicios hay una instancia de Mastodon (mstdn.jmrp.io), un homeserver de Matrix, un PDS de AT Protocol, Home Assistant, Immich, Jellyfin y monitorización.",
        "Los servidores Model Context Protocol se publican en mcp.jmrp.io, sobre la misma infraestructura: libgen (sin credenciales) y gitlab (token por petición).",
        "Tor: tres nodos, un puente en Alicante que ejecuta obfs4 y WebTunnel, y dos relays intermedios en VPS de IONOS, uno en Londres y otro en Madrid.",
        "Tubería de seguridad: un honeypot en MikroTik y la coincidencia de patrones de nginx alimentan a CrowdSec, que a su vez acciona los bouncers del router y de la capa web.",
      ],
    },
  },
  {
    url: "/uses/",
    en: {
      title: "Uses",
      lines: [
        "The hardware, software and services actually in rotation: router and network gear, servers and mini PCs, development tools, and the self-hosted services listed under Homelab.",
      ],
    },
    es: {
      title: "Uses",
      lines: [
        "El hardware, el software y los servicios que están realmente en uso: router y equipamiento de red, servidores y mini PCs, herramientas de desarrollo y los servicios autoalojados que aparecen en Homelab.",
      ],
    },
  },
  // Restates src/content/pages/<locale>/privacy.mdx and must move with it.
  // These lines said for 24 days that the edge worker kept no IP address,
  // after the page and the worker had changed (GEO audit #11, C1).
  // scripts/ci/published-claims.test.mjs pins both texts to the same facts
  // (Cloudflare Web Analytics, IP address recorded), so rewriting the page's
  // account of the worker fails it until this entry is rewritten too.
  {
    url: "/privacy/",
    en: {
      title: "Privacy",
      lines: [
        "No cookies, no third-party scripts, no advertising network, no cross-site tracking, and no mailing list.",
        "Measurement is named in full rather than summarized. Page views are counted by Cloudflare Web Analytics, with a script served from this domain that strips the query string and fragment before reporting and sets no cookie.",
        "An edge worker the author runs at Cloudflare records one row per request with the same fields as the server logs, IP address included, plus what only the edge knows, such as which Cloudflare data centre answered and the bot score Cloudflare gives the request. Cloudflare keeps those rows for about ninety days; every five minutes they are copied into the author's own monitoring database, which keeps them, and its copy of the server logs, for ninety days. The server's log files themselves are kept for one year, then deleted. Cloudflare also keeps its own sampled log of the requests to the domain (address, path and query string, user agent, country, status) for 31 days. The project documentation at docs.jmrp.io, hosted by GitHub Pages, is recorded the same way by a second worker, and loads no analytics script.",
        "The logs are not joined with analytics or used to build reader profiles. One part is shared, deliberately: when a request trips a blocklist rule, its address, the rule and the request's host, path and query string, method, status and user agent are sent to the CrowdSec network, as is any address the author blocks by hand. The Content Security Policy and integrity reports a browser may send are kept for one year with the sender's IP address and user agent, and forwarded to a private Telegram chat.",
        "No advertising, no affiliate links and no sponsored content; the only funding routes are two donation links on the projects page, GitHub Sponsors and Ko-fi, named on the privacy page as a conflict-of-interest declaration rather than left for the reader to find.",
      ],
    },
    es: {
      title: "Privacidad",
      lines: [
        "Sin cookies, sin scripts de terceros, sin red publicitaria, sin rastreo entre sitios y sin lista de correo.",
        "La medición se enuncia entera en vez de resumirse. Las páginas vistas las cuenta Cloudflare Web Analytics, con un script servido desde este dominio que elimina la cadena de consulta y el fragmento antes de informar y no pone ninguna cookie.",
        "Un worker que el autor ejecuta en el borde de Cloudflare anota una fila por petición con los mismos campos que los registros del servidor, dirección IP incluida, más lo que solo sabe el borde, como qué centro de datos de Cloudflare respondió o la puntuación de bot que Cloudflare asigna a la petición. Cloudflare conserva esas filas unos noventa días; cada cinco minutos se copian a la base de datos de monitorización del autor, que las conserva noventa días, igual que su copia de los registros del servidor. Los ficheros de registro del servidor se conservan un año y después se borran. Cloudflare guarda además su propio registro, por muestreo, de las peticiones al dominio (dirección, ruta y cadena de consulta, user agent, país, código) durante 31 días. La documentación de los proyectos en docs.jmrp.io, alojada en GitHub Pages, la registra igual un segundo worker, y no carga ningún script de analítica.",
        "Los registros no se cruzan con la analítica ni se usan para construir perfiles de lectores. Una parte se comparte, a propósito: cuando una petición dispara una regla de la lista de bloqueo, su dirección, la regla y el host, la ruta y la cadena de consulta, el método, el código y el user agent de la petición se envían a la red de CrowdSec, igual que cualquier dirección que el autor bloquee a mano. Los informes de Content Security Policy y de integridad que puede enviar un navegador se conservan un año con la dirección IP y el user agent de quien los envía, y se reenvían a un chat privado de Telegram.",
        "Ni publicidad, ni enlaces de afiliado, ni contenido patrocinado; las únicas vías de financiación son dos enlaces de donación en la página de proyectos, GitHub Sponsors y Ko-fi, nombrados en la página de privacidad como declaración de conflicto de intereses en vez de dejarlos a que el lector los descubra.",
      ],
    },
  },
  {
    url: "/license/",
    en: {
      title: "License",
      lines: [
        "Reuse terms differ by kind of work, and the page states each one rather than leaving the rest to be inferred from a single blanket notice.",
        "Articles and blog cover images are released under CC BY 4.0: reusable commercially and in any medium, including derivatives, on condition of crediting the author and marking changes.",
        "The portrait used as the avatar is excluded from that grant, because it identifies a person rather than illustrating an article; the site source is MIT-licensed, and the terms are emitted as machine-readable metadata on every page rather than only stated in prose.",
      ],
    },
    es: {
      title: "Licencia",
      lines: [
        "Las condiciones de reutilización cambian según el tipo de obra, y la página enuncia cada una en vez de dejar el resto a deducir de un único aviso general.",
        "Los artículos y las portadas del blog se publican bajo CC BY 4.0: reutilizables comercialmente y en cualquier medio, derivados incluidos, a condición de citar la autoría e indicar los cambios.",
        "El retrato que se usa como avatar queda fuera de esa cesión, porque identifica a una persona en lugar de ilustrar un artículo; el código del sitio está bajo MIT, y las condiciones se emiten como metadatos legibles por máquina en cada página, no solo enunciadas en prosa.",
      ],
    },
  },
];

/**
 * The site's landing pages, and what each one is for.
 *
 * One table instead of two hand-written blocks: the EN and ES versions were
 * twenty separate template literals that had to be edited in pairs, and the
 * EN half silently omitted the home page that the ES half listed. Whether an
 * entry also advertises a markdown twin is read from {@link TWINNED_PAGES},
 * not written here, so the index can never announce an `index.md` that has no
 * route behind it.
 */
export const SITE_SECTIONS: {
  path: string;
  en: { title: string; description: string };
  es: { title: string; description: string };
}[] = [
  {
    path: "/",
    en: {
      title: "Home",
      description: "The whole site in one orientation page",
    },
    es: {
      title: "Inicio",
      description: "Versión en español del sitio completo",
    },
  },
  {
    path: "/blog/",
    en: {
      title: "Blog",
      description:
        "Technical articles on Nginx, MikroTik, networking, security, embedded firmware, and DevOps",
    },
    es: {
      title: "Blog",
      description:
        "Artículos técnicos sobre Nginx, MikroTik, redes, seguridad, firmware embebido y DevOps",
    },
  },
  {
    path: "/about/",
    en: {
      title: "About",
      description:
        "Who José Manuel Requena Plens is: firmware & software engineer, background, featured open-source projects, and the editorial & corrections policy",
    },
    es: {
      title: "Perfil",
      description:
        "Quién es José Manuel Requena Plens: ingeniero de firmware y software, trayectoria, proyectos destacados y la política editorial y de correcciones",
    },
  },
  {
    path: "/cv/",
    en: {
      title: "CV",
      description: "Professional curriculum vitae and experience",
    },
    es: { title: "CV", description: "Currículum profesional y experiencia" },
  },
  {
    path: "/publications/",
    en: {
      title: "Publications",
      description:
        "Academic papers on acoustics, metamaterials, and ultrasound",
    },
    es: {
      title: "Publicaciones",
      description:
        "Artículos académicos sobre acústica, metamateriales y ultrasonidos",
    },
  },
  {
    path: "/homelab/",
    en: {
      title: "Homelab",
      description:
        "Self-hosted infrastructure: Mastodon, Matrix, AT Protocol PDS, MCP servers, Tor relays",
    },
    es: {
      title: "Homelab",
      description:
        "Infraestructura autoalojada: Mastodon, Matrix, PDS de AT Protocol, servidores MCP, relés Tor",
    },
  },
  {
    path: "/projects/",
    en: {
      title: "Projects",
      description:
        "Curated open-source software he authors and maintains: MCP servers, acoustics tooling, network security; language, license, source and docs per project",
    },
    es: {
      title: "Proyectos",
      description:
        "Software libre que escribe y mantiene: servidores MCP, herramientas de acústica, seguridad de red",
    },
  },
  {
    path: "/projects/contributions/",
    en: {
      title: "Open-source contributions",
      description:
        "Code and documentation merged into GitHub and GitLab projects he does not maintain, grouped by project, with the security advisories and issues he reported to them",
    },
    es: {
      title: "Aportaciones open source",
      description:
        "Código y documentación fusionados en proyectos de GitHub y GitLab que no mantiene, agrupados por proyecto, con los avisos de seguridad y las issues que ha reportado en ellos",
    },
  },
  {
    path: "/tools/",
    en: {
      title: "Tools",
      description:
        "Free browser-based developer tools; all run in the browser, and two make a request you trigger: the certificate inspector looks the domain up in public Certificate Transparency logs and the HTTP header analyzer fetches the URL through a proxy on this site",
    },
    es: {
      title: "Herramientas",
      description:
        "Herramientas gratuitas que se ejecutan en el navegador; dos hacen una petición cuando las usas: el inspector de certificados busca el dominio en registros públicos de Certificate Transparency y el analizador de cabeceras HTTP consulta la URL a través de un proxy de este sitio",
    },
  },
  {
    path: "/feeds/",
    en: {
      title: "Feeds",
      description:
        "RSS feed URLs for both languages, plus the eight curated Bluesky feeds the author runs",
    },
    es: {
      title: "Feeds",
      description:
        "URLs de los feeds RSS en ambos idiomas, más los ocho feeds curados de Bluesky que mantiene el autor",
    },
  },
  {
    path: "/uses/",
    en: {
      title: "Uses",
      description: "Hardware, software, and homelab kept in rotation",
    },
    es: {
      title: "Uses",
      description: "Hardware, software e infraestructura en uso",
    },
  },
  {
    path: "/privacy/",
    en: {
      title: "Privacy",
      description:
        "What the site measures and what it does not: no cookies, no third-party scripts, no ads; the access log fields and their one-year retention, the edge worker, and the report a browser can send back on its own, all named rather than summarized",
    },
    es: {
      title: "Privacidad",
      description:
        "Qué mide el sitio y qué no: sin cookies, sin scripts de terceros, sin anuncios; los campos del registro de acceso y su retención de un año, el worker del borde, y el informe que un navegador puede enviar por su cuenta, todos nombrados en vez de resumidos",
    },
  },

  {
    path: "/license/",
    en: {
      title: "License",
      description:
        "Reuse terms, stated per kind of work: articles, blog cover images and data files under CC BY 4.0, the site source MIT-licensed, and the portrait reserved because it identifies a person",
    },
    es: {
      title: "Licencia",
      description:
        "Condiciones de reutilización, por tipo de obra: artículos y portadas del blog bajo CC BY 4.0, código del sitio bajo MIT, y retrato reservado por identificar a una persona",
    },
  },
];

/**
 * Sections the homepage sends a visitor to.
 *
 * Whether each one also has a markdown twin is NOT written here: it is read
 * from {@link TWINNED_PAGES}, the single list that also drives llms.txt and
 * llms-full.txt. This entry used to carry its own boolean, which is how
 * /blog/ and /tools/ went on being described as twin-less for months after
 * the routes existed, and how /homelab/ would have been announced with a
 * twin that 404s.
 *
 * The optional `note` says what a bare URL cannot: that a listing's items are
 * the documents worth fetching, or why a page has no twin at all.
 */
export const HOME_SECTIONS: {
  path: string;
  title: { en: string; es: string };
  note?: { en: string; es: string };
}[] = [
  {
    path: "/blog/",
    title: { en: "Blog", es: "Blog" },
    note: {
      en: "Listing page. Every post publishes its own markdown twin, and llms.txt lists them all.",
      es: "Página de listado. Cada entrada publica su propio gemelo markdown, y llms.txt los lista todos.",
    },
  },
  {
    path: "/blog/series/",
    title: { en: "Series", es: "Series" },
    note: {
      en: "Curated reading paths: why a cluster of posts exists and in what order to read it.",
      es: "Itinerarios de lectura curados: por qué existe un grupo de entradas y en qué orden leerlo.",
    },
  },
  {
    path: "/tools/",
    title: { en: "Tools", es: "Herramientas" },
    note: {
      en: "Listing page. Every tool publishes its own markdown twin with the full documentation. All of them run in the browser; the certificate inspector also looks the domain up in public Certificate Transparency logs, and the HTTP header analyzer fetches the URL through a proxy on this site.",
      es: "Página de listado. Cada herramienta publica su propio gemelo markdown con la documentación completa. Todas se ejecutan en el navegador; el inspector de certificados busca además el dominio en registros públicos de Certificate Transparency, y el analizador de cabeceras HTTP consulta la URL a través de un proxy de este sitio.",
    },
  },
  { path: "/projects/", title: { en: "Projects", es: "Proyectos" } },
  {
    path: "/projects/contributions/",
    title: {
      en: "Open-source contributions",
      es: "Aportaciones open source",
    },
    note: {
      en: "Build-time snapshot: code and documentation merged into GitHub and GitLab projects the author does not maintain, grouped by project, with the security advisories and issues he reported to them.",
      es: "Instantánea del build: código y documentación fusionados en proyectos de GitHub y GitLab que el autor no mantiene, agrupados por proyecto, con los avisos de seguridad y las issues que ha reportado en ellos.",
    },
  },
  {
    path: "/publications/",
    title: { en: "Publications", es: "Publicaciones" },
  },
  { path: "/cv/", title: { en: "CV", es: "CV" } },
  { path: "/uses/", title: { en: "Uses", es: "Uses" } },
  { path: "/about/", title: { en: "About", es: "Sobre mí" } },
  { path: "/feeds/", title: { en: "Feeds", es: "Feeds" } },
  {
    path: "/homelab/",
    title: { en: "Homelab", es: "Homelab" },
    note: {
      en: "Its twin ships the metric placeholders rather than values: nginx substitutes them as the document is served, so the markdown carries the same live figures as the page and is never cached.",
      es: "Su gemelo lleva los marcadores de las métricas en vez de los valores: nginx los sustituye al servir el documento, así que el markdown trae las mismas cifras vivas que la página y no se cachea nunca.",
    },
  },
  { path: "/privacy/", title: { en: "Privacy", es: "Privacidad" } },
  { path: "/license/", title: { en: "License", es: "Licencia" } },
];
