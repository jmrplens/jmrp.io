# CLAUDE.md - AI Context for jmrp.io

> **Purpose**: Comprehensive context for Claude, Copilot, Gemini, and other AI agents working on this codebase.
> **Last verified**: December 2026 (Astro 7.5.3, Vite 8.4 / Rolldown, UnoCSS 66.14.0, pnpm 12.30, Node 26 LTS, Python 3.15 via pyenv)

## Project Overview

**jmrp.io** is a personal technical blog and portfolio built with **Astro 7** (SSG), focusing on:

- **Zero client-side JavaScript** except for progressive enhancement islands
- **Bilingual (EN/ES)** with Astro's built-in i18n routing
- **WCAG 2.2 AA/AAA accessibility** compliance (axe-core tested)
- **100/100 PageSpeed scores** on all metrics
- **Content Security Policy (CSP)** with nonce-only strategy
- **Optimal CLS**: no layout shifts, proper sizing for all elements

### Core Principles

1. **WCAG 2.2 AA compliance** (AAA when possible): all components must pass axe-core
2. **Zero-JS client-side**: No JavaScript unless absolutely necessary (islands pattern)
3. **Updated packages**: Use latest versions including beta/alpha
4. **Optimal CLS**: No layout shifts, proper sizing for all elements
5. **No duplicate resources**: UnoCSS deduplicates icons globally
6. **Dark-first theme**: Default is dark mode, light mode is the override
7. **Privacy-first tools**: interactive tools compute in the browser. A tool may reach the network only when the user presses its button and only for the target it inspects (today two do: `cert-inspector` queries public Certificate Transparency logs, `http-headers-analyzer` fetches through a no-log proxy on this domain), and every surface that summarizes the tools names those exceptions

---

## Tech Stack

| Layer           | Technology               | Version        |
| --------------- | ------------------------ | -------------- |
| Framework       | Astro                    | 7.5.3          |
| Bundler         | Vite (Rolldown)          | ^8.4.5         |
| Content         | MDX                      | 8.2.1          |
| Styling         | UnoCSS (presetWind4)     | ^66.14.0       |
| Islands         | Preact                   | ^11.3.0        |
| Diagrams        | Mermaid (drawn at build time by `scripts/rehype-mermaid-svg.mjs`) | ^13.0.0 |
| Syntax          | Shiki                    | ^4.8.1         |
| Testing         | Playwright + Axe-core    | ^1.66.1 / ^4.14.1 |
| Icons           | Iconify (12 collections) | @iconify-json/* |
| Package Manager | pnpm (corepack)          | 12.30          |
| Node            | Host and CI: `.nvmrc`    | 26 LTS (floor >=24) |
| Python          | pyenv, `.python-version` | 3.15.2 (`scripts/requirements.txt`) |

---

## Project Structure

```plaintext
/
├── src/
│   ├── content/                # Content Collections (MDX, YAML, BibTeX)
│   │   ├── posts/              # Blog posts (MDX, numbered: 001-slug.mdx)
│   │   │   ├── en/             # English posts
│   │   │   └── es/             # Spanish posts
│   │   ├── tools/              # Interactive tools (MDX)
│   │   ├── cv/                 # Resume data (main.yaml)
│   │   ├── publications_data/  # papers.bib + coauthors.yaml
│   │   └── site_config/        # site.yaml + socials.yaml
│   ├── content.config.ts       # Collection schemas (Zod)
│   ├── types.ts                # Global TypeScript types
│   ├── components/
│   │   ├── apps/               # Interactive tools (vanilla JS, no Preact)
│   │   ├── ui/                 # 70+ reusable UI components
│   │   ├── layout/             # BaseHead, Header, Footer, ToC
│   │   ├── homelab/            # Preact components, SSR-only (metrics injected by nginx, see ssr-tokens.ts)
│   │   ├── blog/               # PostCard, PostGrid, TagCloud
│   │   ├── cv/                 # CV-specific components
│   │   └── publications/       # PublicationItem
│   ├── pages/                  # File-based routing
│   ├── layouts/                # BaseLayout, ToolLayout
│   ├── styles/                 # Global CSS, design tokens
│   ├── integrations/
│   │   ├── pre-build/          # Beacon setup, download totals
│   │   └── post-build/         # CSP, compression, HTML minify
│   ├── utils/                  # Shared utilities
│   └── languages/              # Custom Shiki grammars (RouterOS)
├── scripts/
│   ├── ci/                     # ~13 CI automation scripts
│   └── *.mjs                   # Development + deploy tools (deploy-swap, deploy-live, etc.)
├── workers/                    # The zone's 3 Cloudflare Workers + edge tools (see workers/README.md)
├── tests/                      # 33 Playwright spec files + utils
├── docs/                       # Extended documentation
├── public/                     # Static assets (favicons, llms.txt, PDFs)
└── dist/                       # Build output (atomic swap deployment)
```

---

## Content Collections

### `posts`: Blog Posts (MDX)

```yaml
title: string # Required
slug: string # Required; must start with the NNN- numeric prefix
publishedDate: Date # Required (YYYY-MM-DD)
updatedDate: Date # Optional (else dateModified falls back to publishedDate)
description: string # Optional (≤ 155 chars for SEO)
author: string # Optional
authorEmail: string # Optional
draft: boolean # Default: false
tags: string[] # Default: []
coverImage: ImageMeta # Optional (relative image → AVIF+WebP <picture>)
# --- GEO / structured-data fields ---
articleType: "BlogPosting" | "TechArticle" # Default: BlogPosting (use TechArticle for guides)
proficiencyLevel: "Beginner" | "Intermediate" | "Expert" # Optional (TechArticle)
topics: { name: string; wikidata: string }[] # Wikidata Q-ids → about (first) + mentions (rest), max 6
faq: { question: string; answer: string }[] # → FAQ section + FAQPage JSON-LD
howto: # Optional: step-by-step guides → HowTo JSON-LD
  { name, totalTime?, tools?[], supplies?[], steps[{ name, text, anchor? }] }
```

File naming: `001-post-slug.mdx`. Files starting with `_` are excluded.

> **GEO baseline (every post):** includes a `<TLDRSummary>` near the top, after a
> short intro paragraph (the "entradilla"), before the first `##` (the TL;DR
> answer-target, rendered as `<h2>`; consistent format: cover → intro → TL;DR →
> body); sets `articleType: "TechArticle"` for guides; carries verified
> `topics` Q-ids and a genuine `faq`. The **FAQ section, the JSON-LD (TechArticle/
> FAQPage/HowTo + `about`/`mentions`), the author bio card (`AuthorCard`), and the
> References list are emitted automatically by `BlogPost.astro`** from the frontmatter;
> never hand-add `<FAQ>`/`<AuthorCard>`/schema in MDX. Spanish posts carry their own
> translated `faq` and the SAME `topics` Q-ids. Verify Q-ids via the Wikidata
> `wbsearchentities` API before use.

### `tools`: Interactive Tools (MDX)

```yaml
title: string # Required
slug: string # Required
description: string # Required (≤ 155 chars)
subtitle: string # Optional
icon: string # UnoCSS class (e.g. "i-mdi:shield-lock-outline")
category: enum # "security" | "developer" | "network" | "embedded" | "mikrotik"
tags: string[] # Default: []
publishedDate: Date # Optional
updatedDate: Date # Optional
```

> **No `appComponent` / `appProps` in frontmatter.** Since the per-tool CSS
> split (2026-08-22) each MDX imports its own app component and passes its own
> props in JSX; there is no registry to name. `sitemap-post-dates.ts` reads the
> `@components/apps/*.astro` import statements straight from the MDX to fold the
> component's git date into the tool's `<lastmod>`.

17 tools: `base64-encoder`, `cert-inspector`, `color-contrast-checker`, `cron-builder`, `csp-builder`, `etm-envelope-visualizer`, `hash-calculator`, `http-headers-analyzer`, `modbus-frame-builder`, `nginx-config-generator`, `password-generator`, `pin-brute-force-calculator`, `regex-tester`, `string-pool-packer`, `subnet-calculator`, `timestamp-converter`, `wireguard-config-generator`.

> **When adding/removing/renaming a tool**: the category pages narrate what each
> category's CURRENT tools do. Update `<cat>Desc` AND `<cat>Context` under
> `pages.toolsCategory` in `src/i18n/translations/{en,es}/common.ts` (both
> locales): a context that names a tool the category no longer has is a
> checkable lie. The tool's own `description` should say where it runs
> ("Runs client-side" when nothing leaves the browser; it is the claim AI
> answer engines select on). A tool that makes a request says what it
> fetches and from where, and any sentence about the tools as a whole names
> the networked ones: "All of them run in your browser; the certificate
> inspector also looks the domain up in public Certificate Transparency logs,
> and the HTTP header analyzer fetches the URL through a proxy on this site"
> (`pages.tools.intro`, the home FAQ, `llms.txt` and its twins). The
> certificate inspector never contacts the host itself.
> "All 17 run client-side" is false, and GEO audit #11 (A1) caught it on
> five surfaces; `scripts/ci/published-claims.test.mjs` now fails on it.

### `site_config`: Discriminated Union

**`type: "site"` (site.yaml)**: `title`, `description`, `author`, `url`, `keywords`, `fediverse_creator`, `locale`, `name`, `jobTitle`, `social[]`, `person`, `social_links[]`, `theme_color`, `background_color`, `logo_text`, `nav[]`, `hero { title, subtitle, bio[] }`, `featured_projects[]`, `shortcuts[]`.

**`type: "socials"` (socials.yaml)**: `github_username`, `gitlab_username`, `linkedin_username`, `mastodon_username`, `bluesky_handle`, `bluesky_did`, `x_username` (footer link plus `twitter:site`/`twitter:creator`), `credly_username` (whose public badges the build reads, see Credly badges below), `scholar_userid`, `orcid_id`, `matrix_id`, `work_url`, `custom_social[]`.

### `cv`: Resume Data (YAML)

Array of sections with discriminated union by `type`:

- **`map`**: Key-value items with optional links
- **`time_table`**: Timeline items (title, institution, department, location, year, summary)
- **`list_groups`**: Skill groups with categories, icons, and levels
- **`certificate_list`**: Certificate groups with school, time, links

### `publications_data`: Academic Papers

- `papers.bib`: BibTeX entries parsed via `citation-js`
- `coauthors.yaml`: Map of co-author surnames → name variants + profile URLs

---

## Tools Architecture

### Routing

- `/tools/` → `tools/index.astro` (grouped by category, ordered: security=1, developer=2, network=3, embedded=4, mikrotik=5)
- `/tools/[slug]/` → `tools/[...slug].astro` → `ToolPage.astro`, which renders the MDX body inside `ToolLayout`; the MDX itself imports its app component (no registry)
- `/tools/categories/[category]` → category filter pages

### ToolLayout Props

```typescript
{ title, description, subtitle?, icon, slug, extraSchema? }
```

Auto-generates `SoftwareApplication` JSON-LD. Slots: `default` (tool component), `info` (MDX documentation).

### App Components (NOT Preact)

Located in `src/components/apps/`. Each is **Astro-only** using `<script is:inline>` with DOM manipulation via `data-*` attributes. IDs generated with `crypto.getRandomValues()`. Examples: `CSPBuilder.astro` (2213 lines), `HashCalculator.astro` (577 lines).

> **Important**: Tools do NOT use Preact. The `src/components/homelab/` components are Preact but render **SSR-only** (no `client:*` directives, zero JS shipped): every metric is an `HLM_*` placeholder token that **nginx replaces at serve time** with a fresh, locale-formatted value (stale-while-revalidate, ~60 s). The token registry is `src/components/homelab/ssr-tokens.ts`; its mirror (data sources, formatting, and the substitution filter) lives OUTSIDE the repo in `/etc/nginx/lua/homelab_ssr_metrics.lua`. Keep both in sync when adding/removing a metric; an out-of-sync token degrades to a dash placeholder (U+2014). In `astro preview`/E2E the raw `HLM_*` tokens are visible on `/homelab/`, which is expected: only nginx substitutes them.

---

## Layouts

### BaseLayout

```typescript
interface Props {
  title: string;
  description?: string;
  type?: string; // "website" | "article" | "profile"
  schema?: Record<string, unknown> | Record<string, unknown>[];
  image?: string;
  noIndex?: boolean; // Default: false; outputs <meta name="robots" content="noindex, follow">
  publishDate?: Date;
  modifiedDate?: Date;
  authors?: string[];
  tags?: string[];
}
```

Includes: BaseHead, Header, Footer, SRIEventListener, skip link, theme toggle script with MutationObserver, View Transitions handlers (`astro:before-swap` / `astro:after-swap`).

### ToolLayout

```typescript
interface Props {
  title: string;
  description: string;
  subtitle?: string;
  icon: string; // UnoCSS icon class
  slug: string;
  extraSchema?: Record<string, unknown>;
}
```

---

## SEO & Metadata System (BaseHead)

```typescript
interface Props {
  title: string;
  description?: string;
  image?: string | ImageMetadata;
  type?: string; // Default: "website"
  noIndex?: boolean; // Default: false
  publishDate?: Date;
  modifiedDate?: Date;
  authors?: string[];
  tags?: string[];
  schema?: Record<string, unknown> | Record<string, unknown>[];
}
```

### Key Behaviors

- **Title truncation**: ≤65 chars with progressive fallback (`title | author` → `title | JMRP` → `title`)
- **OG Image**: Optimized to WebP 1200×630 via `getImage()`. Default: `mehome_landscape.webp`
- **Fonts**: Space Grotesk (display) + IBM Plex Sans (body) + IBM Plex Mono (mono) via Astro Fonts API (`fontProviders.fontsource()`), CSS vars `--font-space-grotesk`, `--font-ibm-plex-sans`, `--font-ibm-plex-mono`
- **Favicons**: WebP + PNG (32×32), Apple Touch Icon (180×180)
- **Cloudflare Analytics**: `cf-beacon.js` injected only in production with `PUBLIC_CF_BEACON_TOKEN`

### JSON-LD Schema System

Generates `@graph` array with automatic schemas:

1. **WebSite**: `@id: #website`, publisher as Person with `sameAs` social links
2. **SiteNavigationElement**: One item per nav entry in site config
3. **BreadcrumbList**: Auto-generated from `Astro.url.pathname`
4. **Page-specific**: Merged from `schema` prop (BlogPosting, SoftwareApplication, ProfilePage, etc.)

All JSON-LD wrapped in `safeJsonLd()`, which escapes `<`, `>`, `&`, `\u2028`, `\u2029` to prevent XSS.

---

## CSS Design System

### Files

- `src/styles/global.css` (542 lines): Variables, theme, Shiki, typography
- `src/styles/blog.css`: Blog post styles
- `src/styles/rss.css`, `skills.css`: RSS, CV styles
- `src/styles/components/`: Homelab component styles

### Design Tokens (CSS Custom Properties)

**Theme (Dark-first)**. Source of truth: `src/styles/tokens.css` (the redesign's
amber brand; an older purple palette lingered in docs until 2026-08). The full
file also carries intent aliases (`--color-meta`, `--accent-dim`), state
palettes and the `--dg-*` diagram ramps; below are just the core tokens:

```css
/* Dark (default) */
--color-bg: #0a0a0b;
--color-bg-secondary: #101013;
--color-bg-subtle: rgb(255 255 255 / 5%);
--color-text: #b6b5ae;
--color-text-muted: #8c8a82;
--color-text-heading: #f4f2ec;
--color-primary: #f5a623; /* amber */
--color-primary-hover: #ffbb4d;
--color-on-primary: #0a0a0b;
--color-accent: #f5a623;
--color-border: #26262c;
--color-bg-header: rgb(10 10 11 / 72%);

/* Light (override). KEEP-IN-SYNC: light-tokens */
--color-bg: #fafaf7;
--color-bg-secondary: #fff;
--color-bg-subtle: rgb(0 0 0 / 5%);
--color-text: #46453f;
--color-text-muted: #666560;
--color-text-heading: #1a1a18;
--color-primary: #8f5300; /* amber darkened to AA as text */
--color-primary-hover: #c07a10;
--color-on-primary: #fff;
--color-accent: #8f5300;
--color-border: #dcdbd3;
--color-bg-header: #eae9e2;
```

The CV PDFs share this palette: `scripts/cv/design-template.mjs` and
`ats-template.mjs` embed the light tokens (marked `KEEP-IN-SYNC: light-tokens`).

**Typography**: `--font-display: var(--font-space-grotesk)` (headings, large numbers, card titles), `--font-body: var(--font-ibm-plex-sans)` (paragraphs, UI text), `--font-mono: var(--font-ibm-plex-mono)` (kickers, code, data, the logo). Weights: `--fw-normal` (400), `--fw-medium` (500), `--fw-semibold` (600), `--fw-bold` (700), `--fw-extrabold` (800).

**Border radii**: `--radius-sm` (4px), `--radius-md` (8px), `--radius-lg` (16px).

**Borders**: `--border-1: 1px solid var(--color-border)`, `--border-2: 2px solid var(--color-border)`.

**Spacing**: `--space-xs` (0.25rem), `--space-sm` (0.5rem), `--space-md` (1rem), `--space-md-lg` (1.5rem), `--space-lg` (2rem), `--space-lg-xl` (3rem), `--space-xl` (4rem).

**Layout**: `--header-height: 64px`, `--max-width-container: 1200px`, `--max-width-prose: 70ch`.

**Z-indices**: `--z-fab: 900`, `--z-header: 1000`, `--z-backdrop: 1010`, `--z-drawer: 1020`.

**Theme switching**: Dark-first with `@media (prefers-color-scheme: light)` override and `:root[data-theme="light/dark"]` explicit toggle.

---

## UI Components (70+)

### Content & Summary

| Component     | Import                             | Key Props                                                          |
| ------------- | ---------------------------------- | ------------------------------------------------------------------ |
| `TLDRSummary` | `@components/ui/TLDRSummary.astro` | Slot content (TL;DR answer-target: near the top of every post, after the intro) |
| `FAQ`         | `@components/ui/FAQ.astro`         | `items: {question,answer}[]`, `open?`: usually wired from the `faq` frontmatter (renders FAQ + FAQPage JSON-LD), not imported in MDX |
| `Callout`     | `@components/ui/Callout.astro`     | `type: "info"\|"warning"\|"error"\|"success"\|"tip"\|"note"\|"keypoint"\|"important"`, `title?` |
| `Collapsible` | `@components/ui/Collapsible.astro` | `title`, `open?`                                                   |

### Status & Version

| Component          | Import                                  | Key Props                                                   |
| ------------------ | --------------------------------------- | ----------------------------------------------------------- |
| `StateNotice`      | `@components/ui/StateNotice.astro`      | `type: "deprecated"\|"mandatory"\|"experimental"\|"preview"\|"breaking"\|"security"` |
| `VersionBadge`     | `@components/ui/VersionBadge.astro`     | `version`, `status?`                                        |
| `SecurityRating`   | `@components/ui/SecurityRating.astro`   | Rating display                                              |
| `DeprecatedNotice` | `@components/ui/DeprecatedNotice.astro` | Deprecation banner                                          |

### Lists & Steps

| Component      | Import                              | Key Props                                                 |
| -------------- | ----------------------------------- | --------------------------------------------------------- |
| `CheckList`    | `@components/ui/CheckList.astro`    | Item attr: `data-check="check\|cross\|warning\|optional"` |
| `StepByStep`   | `@components/ui/StepByStep.astro`   | `title`                                                   |
| `Prerequisite` | `@components/ui/Prerequisite.astro` | Prerequisites list                                        |

### Documentation

| Component       | Import                               | Key Props               |
| --------------- | ------------------------------------ | ----------------------- |
| `DirectiveCard` | `@components/ui/DirectiveCard.astro` | Directive documentation |
| `APIEndpoint`   | `@components/ui/APIEndpoint.astro`   | API endpoint docs       |
| `KeyValue`      | `@components/ui/KeyValue.astro`      | Key-value display       |

### Comparison & Decision

| Component      | Import                              | Key Props                                             |
| -------------- | ----------------------------------- | ----------------------------------------------------- |
| `BeforeAfter`  | `@components/ui/BeforeAfter.astro`  | `beforeLabel`, `afterLabel`, slots: `before`, `after` |
| `DecisionTree` | `@components/ui/DecisionTree.astro` | Decision flow                                         |

### Code & Terminal

| Component         | Import                                                                                                      | Key Props                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `Code`            | `@components/ui/Code.astro`                                                                                 | `lang`, `title`, `showLineNumbers`, `highlight` |
| `CodeBlock`       | `@components/ui/CodeBlock.astro`                                                                            | `lang`: bare highlight, no chrome (for TabPanel) |
| `FileContent`     | `@components/ui/FileContent.astro`                                                                          | `filename`, `language`, `collapsible`           |
| `TerminalCommand` | `@components/ui/TerminalCommand.astro`                                                                      | `title`, `prompt`                               |
| `TerminalOutput`  | `@components/ui/TerminalOutput.astro`                                                                       | Output display                                  |
| `TerminalSession` | `{ TerminalSession, TerminalSessionCommand, TerminalSessionOutput }` from `@components/ui/terminal-session` | Multi-command sessions                          |

### Visual & Data

| Component        | Import                                | Key Props                                                  |
| ---------------- | ------------------------------------- | ---------------------------------------------------------- |
| `Mermaid`        | `@components/ui/Mermaid.astro`        | `caption`, `maxWidth`, `maxHeight`, `ariaLabel` (required) |
| `BarChart`       | `@components/ui/BarChart.astro`       | `data`, `title`; `labelHeader`/`valueHeader` name the twin table's columns |
| `BrowserSupport` | `@components/ui/BrowserSupport.astro` | `browsers: BrowserInfo[]`                                  |
| `Table`          | `@components/ui/Table.astro`          | `title`, `striped`, `highlight`                            |
| `Timeline`       | `@components/ui/Timeline.astro`       | Timeline events                                            |

### Tabs

| Component       | Import                                          | Key Props                    |
| --------------- | ----------------------------------------------- | ---------------------------- |
| `Tabs/TabPanel` | `{ Tabs, TabPanel }` from `@components/ui/tabs` | `label: string` for TabPanel |

### Media & Other

| Component          | Import                                  | Key Props                         |
| ------------------ | --------------------------------------- | --------------------------------- |
| `YouTube`          | `@components/ui/YouTube.astro`          | `id`, `title`                     |
| `References`       | `@components/ui/References.astro`       | Auto-collected from content links |
| `CopyButton`       | `@components/ui/CopyButton.astro`       | Copy-to-clipboard                 |
| `IconDetector`     | `@components/ui/IconDetector.astro`     | Icon consistency check            |
| `SRIEventListener` | `@components/ui/SRIEventListener.astro` | Reports failed loads of `integrity` resources; re-fetches and hashes to tell a real SRI mismatch from a blocked load |
| `ThemeToggle`      | `@components/ui/ThemeToggle.astro`      | Theme switcher                    |

### Diagram & Embedded

Zero-JS, theme-aware, responsive SVG/CSS diagrams for systems/embedded/C++/networking. All render `role="img"` with i18n `aria-label` (keys under `components.*`). Prefer these over `Mermaid` for the structured cases; keep `Mermaid` for arbitrary graphs.

| Component         | Import                                  | Key Props                                                        |
| ----------------- | --------------------------------------- | --------------------------------------------------------------- |
| `MemoryMap`       | `@components/ui/MemoryMap.astro`        | `bars[]`, `scale: "shared"\|"fill"`: memory region bars        |
| `StructPacking`   | `@components/ui/StructPacking.astro`    | `members[]`, `arch: "32-bit"\|"64-bit"`: padding + `sizeof`    |
| `RegisterMap`     | `@components/ui/RegisterMap.astro`      | `fields[] {name,bits}`, `width`: register bit-fields           |
| `ByteFrame`       | `@components/ui/ByteFrame.astro`        | `fields[] {label,bytes,variable?}`: single-row byte layout     |
| `PacketDiagram`   | `@components/ui/PacketDiagram.astro`    | `fields[] {name,bits}`, `bitsPerRow`: RFC multi-row header     |
| `SubnetSplit`     | `@components/ui/SubnetSplit.astro`      | `ip`, `prefix`: IP network/host split + facts                  |
| `BitwiseOp`       | `@components/ui/BitwiseOp.astro`        | `a`, `op`, `b?`, `width`: bitwise op bit-by-bit                 |
| `NumberBases`     | `@components/ui/NumberBases.astro`      | `value`, `bits`: hex/dec/oct/bin                               |
| `FloatLayout`     | `@components/ui/FloatLayout.astro`      | `value`, `precision`: IEEE 754 bit layout                      |
| `TimingDiagram`   | `@components/ui/TimingDiagram.astro`    | `signals[] {name,wave,data?}`: WaveDrom-subset SVG waveforms   |
| `EncodingDiagram` | `@components/ui/EncodingDiagram.astro`  | `rows[] {label,bytes[]}`: token → bytes (UTF-8/base64)         |
| `DeltaCompare`    | `@components/ui/DeltaCompare.astro`     | `rows[] {label,before,after}`, `unit`: before/after metrics    |
| `LayerStack`      | `@components/ui/LayerStack.astro`       | `layers[] {name,note?}`: stacked HW/SW layers                  |
| `CallStack`       | `@components/ui/CallStack.astro`        | `frames[] {name,detail?}`: call frames + growth                |
| `Matrix`          | `@components/ui/Matrix.astro`           | `rows`, `cols`, `cells[][]`, `highlight?`: labelled 2-D grid   |
| `Pipeline`        | `@components/ui/Pipeline.astro`         | `stages[] {name,note?,via?}`: numbered stages + data-flow      |
| `ForkJoin`        | `@components/ui/ForkJoin.astro`         | `before?[]`, `branches[]`, `after?[]`: fork→join data-flow; a branch may be a chain (lane)     |
| `ThemeImage`      | `@components/ui/ThemeImage.astro`       | `src` or `srcLight`+`srcDark`, `alt`: light/dark image swap    |
| `FileDownload`    | `@components/ui/FileDownload.astro`     | `href`, `filename`, `size?`: download card                     |
| `HttpExchange`    | `@components/ui/HttpExchange.astro`     | `method`, `path`, `responses[] {label?,status,statusText?,headers?,body?,bodyLang?,note?,tone?,verdict?}`, `requestHeaders?`, `requestBody?`, `title?`, `caption?`: one request, its answers side by side |
| `SelectionTree`   | `@components/ui/SelectionTree.astro`    | `root {name,type?,state?,note?,spine?,children?}`, `title?`, `operation?`, `verdict?`, `verdictTone?`, `caption?`: tree with per-node state and a heavier spine path |

### Barrel Exports

- `tabs.ts`: Re-exports `Tabs` + `TabPanel`
- `terminal-session.ts`: Re-exports `TerminalSession` + `TerminalSessionCommand` + `TerminalSessionOutput`

### Component Documentation

- **Full component docs**: `src/components/ui/README.md`
- **Agent quick reference**: `src/components/ui/AGENTS.md`
- **Blog writing guide**: `docs/BLOG_POST_GUIDE.md`
- **Accessibility guide**: `docs/ACCESSIBILITY_GUIDE.md`

---

## Utility Functions

| File                 | Exports                                                     | Purpose                                              |
| -------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| `blog.ts`            | `getUniqueTags(posts)`                                      | Unique tags with counts, sorted by frequency         |
| `content.ts`         | `stripExtension(entry)`                                     | Clean file extensions for collection IDs             |
| `cv.ts`              | `getCVData()`                                               | Read/parse CV from `src/content/cv/main.yaml`        |
| `github.ts`          | `GitHubRepo`, `GitHubProfile`, fetch fns                    | GitHub API interfaces + optional `GITHUB_TOKEN`      |
| `html.ts`            | `stripHtml()`, `sanitize()`, `escapeHtml()`, `safeJsonLd()` | HTML sanitization (sanitize-html + he)               |
| `icons-extractor.ts` | `extractIcons(data)`                                        | Recursive icon field extraction for UnoCSS           |
| `icons.ts`           | `iconMap`                                                   | 60+ language/extension → Iconify icon mappings       |
| `publications.ts`    | `PublicationItem`, `PublicationGroup`                       | BibTeX parsing via citation-js, co-author enrichment |
| `shiki.ts`           | `resolveShikiLanguage()`, `getHighlighter()`                | Singleton Shiki highlighter, RouterOS custom grammar |
| `site.ts`            | `getSiteUrl()`, `getAbsoluteUrl(path)`                      | URL construction from `import.meta.env.SITE`         |

### Global Types (`src/types.ts`)

```typescript
(SiteConfig,
  SocialsConfig,
  CVData,
  CVSection,
  CVSkillGroup,
  CVCertificateGroup);
```

---

## UnoCSS Configuration

### Presets

```typescript
presetWind4({ preflights: { reset: false } });
presetIcons({
  prefix: "i-",
  extraProperties: { display: "inline-block", "vertical-align": "middle" },
});
```

### Icon Collections (12)

`mdi`, `logos`, `simple-icons`, `devicon`, `carbon`, `tabler`, `heroicons`, `lucide`, `fa-solid`, `fa-brands`, `fa-regular`, `vscode-icons`

> Note: `@iconify-json/marketeq` is installed but NOT in the `iconCollections` extractor array.

### Icon Pattern

```html
<span class="i-{collection}:{icon-name}"></span>
```

### Custom Extractors

- `icon-extractor`: Detects `collection:name` patterns in YAML/MDX without `i-` prefix
- Safelist in `uno.config.ts` for dynamically generated icons (Timeline, BrowserSupport, file types)

---

## Build System

### Build Command (Blue/Green Symlink Swap)

```bash
pnpm build
# package.json "build" wiring:
#   pnpm run build:cv   # content-hash cache (.cache/cv-build.json): skips the ~70s LaTeX compile
#                       # unless CV YAML / cv_latex sources / scripts changed; `pnpm build:cv --force`
#                       # (or CV_BUILD_FORCE=1) recompiles and refreshes the embedded GitHub stats
#   && DIST_DIR=$(node scripts/deploy-swap.mjs prepare)   # picks builds/blue or builds/green (whichever is inactive), empties it
#   && astro build --outDir $DIST_DIR                      # Astro builds straight into that dir; post-build hooks run here
#   && node scripts/deploy-swap.mjs swap $DIST_DIR          # unchanged files take the live build's mtime, then atomically retargets the `dist` symlink (ln -sfn + mv -T / rename(2))
#   && node scripts/deploy-live.mjs                         # publish actions AFTER the swap (see Deployment below)
```

`dist` is a symlink to `builds/blue` or `builds/green` (never a real directory once bootstrapped): Nginx always resolves it to a fully-built tree, so there's no window where `dist/` is empty or half-written. `scripts/deploy-swap.mjs` also auto-migrates a legacy real `dist/` directory into `builds/<color>` the first time it runs.

> ⚠️ No lock guards concurrent builds: running `pnpm build` twice in parallel on the same worktree can race on `deploy-swap.mjs prepare`/`swap`. Not currently an issue (builds are triggered manually/serially), but don't script concurrent invocations without adding one.

### Pre-Build Integrations

| Integration      | Purpose                                                    |
| ---------------- | ---------------------------------------------------------- |
| `beacon.ts`      | Cloudflare beacon analytics setup                          |
| `downloads.ts`   | Release-download totals (`src/data/downloads.json`)        |
| `refreshCredlyBadges` (`scripts/credly/badges.mjs`) | Reads the public badges of `credly_username` from Credly's API (`/users/<name>/badges.json`, no key) into the COMMITTED snapshot `src/data/credly-badges.json`, self-hosts each badge's artwork as `src/assets/achievements/credly-<slug>.png`, and when the list changed regenerates `public/identity/person.jsonld`. The snapshot feeds the Credly group of the contributions shelf, the page's `award` and every `#person`'s `hasCredential` (`badgeCredentials` in `scripts/utils/person-schema.mjs`), so CI renders what git holds. A Credly that cannot be reached only warns and keeps the snapshot. A new badge is live from that deploy; `deploy-live.mjs` then lists the snapshot, the identity file and the artwork as uncommitted, asking for a `content` commit, and the other sites reading the `#person` get the badge once it is merged |
| `image-cache.ts` | Certifies the optimized-image cache before every build. `vite-plugin-image-optimizer` keys its cache by PATH (`dist/index.js:241`), and that key encodes neither the `public/` file's content nor the encoder settings. Both holes bit: a replaced `public/favicon.png` shipped as the January 32x32 blob while both RSS feeds declared 144, and 71 of the 167 bundled blobs predate `cc25c54`, which added `compressionLevel: 9`. The guard hashes each `public/` source into `.cache/optimized-images/.image-sources.json` and drops what it cannot certify: the whole directory when the settings signature does not match or no manifest exists (one cold pass, 41 s measured; the 84 lossless AVIF are never cached, so they are not part of that cost). `scripts/ci/check-public-asset-fidelity.mjs` is the matching detector, in `pnpm verify` and CI. |

### Post-Build Pipeline (`astro:build:done`, `src/integrations/post-build.ts`)

Runs **inside** the build, before the swap: it transforms the not-yet-live `builds/<color>` output and, for the generated Nginx config, writes *outside* it (see "Generated Nginx config never enters the served tree" below). Each step is wrapped in a `timed()` helper (`src/integrations/timing.ts`) that logs `⏱ {step}: {seconds}s` for baseline telemetry.

1. `prepareNginxStaging()`: empties the staging dir before anything is written, so an artifact left by a generator that no longer exists is never delivered and a previous run's leftovers cannot pass for this build's output
2. `extractCssDataUris()`: CSS data URI extraction to physical files
3. `processHtmlFiles()`: SRI integrity hashes, nonce attributes, inline style → class, data URI extraction, HTML minification. It also publishes the Cloudflare beacon under a content-addressed path, `/scripts/cf-beacon.<first 12 hex of its SHA-512>.js` (`beacon-version.ts`), which pages load with the usual SRI and nonce, and keeps `/scripts/cf-beacon.js` in the build for old cached HTML: the edge Worker strips the query string from its cache key, so the earlier `?v=` never versioned the edge copy (GEO audit #11). And it removes the `<style>` Mermaid puts in each diagram (`svg-styles.ts`): empty, its CSS in a `set:html` attribute, until `@astrojs/markdown-remark` 7.3.8, and since then Mermaid's light-theme CSS, which would override the site's diagram colors
4. `patchRssEnclosureLengths()` (`rss-enclosures.ts`): sets every RSS `<enclosure length>` to the built file's size and fails the build if a referenced cover is missing. `src/utils/rss.ts` emits `length="0"` as a placeholder because the covers are written after the feed renders, and `scripts/ci/validate-rss.mjs` rejects any 0 that reaches `dist`. Runs before `compressAssets` (which snapshots `rss.xml`); enclosures are JPEG, so the PNG-only `optimizeImages` cannot change a length
5. `finalizeCspConfig()`: generates `security_headers.conf` + `security_headers_assets.conf` into the staging dir (never into the build output)
6. `generateBlogRedirects()`, `generateDocsRedirects()`, `generateTagRedirects()`, `generatePdfCaseRedirects()`: the http-level `map` blocks for retired blog URLs, `/docs/<repo>`, retired tags and case variants of the files under `/pdf/`, written to `<staging>/maps/`. The PDF map uses a case-sensitive regex to exempt each real name and a case-insensitive one to redirect every other spelling: a plain string key in an Nginx `map` is compared case-insensitively, so an exact-name exemption would swallow every variant. `generateTagRedirects()` fails the build when a retired tag is also a page of the build (`shadowed-pages.ts`): Nginx redirects before it looks at files, so a tag used again stayed unreachable (`/blog/tags/performance/`, GEO audit #15). Remove its entry from `src/data/tag-redirects.json`
7. `verifyMarkdownTwins()`: one of the two steps that VERIFY instead of transforming. Runs `scripts/ci/check-markdown-twins.mjs`, which fails the build when a page, its markdown twin, the `<link rel="alternate" type="text/markdown">` / JSON-LD `encoding` announcement, `llms.txt`, `llms-full.txt` and the sitemap disagree. Every built page must match exactly one entry of `PAGE_CLASSES`, so a new page type cannot silently skip twins (GEO audit #6, A2/M5/M8/A3).<br>**Adding a page**: twins are hand-written routes: a prose page needs `src/pages/<page>/index.md.ts` AND `src/pages/es/<page>/index.md.ts`, then its path added to the `singleton` entry of `PAGE_CLASSES`; a new route *shape* needs a new class entry with a `pattern` and a written `reason`. The failure message prints this remedy.
8. `verifyDlPairing()`: the second verifying step. Runs `scripts/ci/check-dl-pairing.mjs`, which fails the build when any `<dl>` group on a built page is not `<dt>` then `<dd>`: a group starting with `<dd>`, a `<dt>` with no `<dd>` after it, a `<div>` group missing either or holding two groups, or a stray element. Value-first tiles made answer engines pair each label with the next tile's figure (GEO audit #11, C2), and neither html-validate nor axe reports the order. To draw a value above its label, keep `<dt>` then `<dd>` in the DOM and reorder with CSS (`display: flex; flex-direction: column` on the group, `order: -1` on the `dd`). The three verifying steps share one `runBuildGuard()` helper: exit 1 is a finding; any other status means the guard could not run.
9. `verifyJsonLdSize()`: the third verifying step. Runs `scripts/ci/check-jsonld-size.mjs`, which fails the build when any JSON-LD block of a built page is over 80 KB: the Schema Markup Validator returns 200 with 0 objects for a block that size (the 268 KB block of `/projects/contributions/`, GEO audit #13, M4), while every range check still passes. It runs inside the build because only the live contributions data, which CI never builds from, makes that block grow, and the scheduled rebuild runs no other check. On success it prints the largest block and its margin under the cap.
10. `generateMdTwinAlternates()`: the `map` that announces each page's markdown twin, written to `<staging>/maps/`
11. `generateHomelabPreload()` (`homelab-preload.ts`): `maps/homelab_preload.conf`, a volatile `map $uri $jmrp_homelab_preload` holding the `rel=preload` links of the built `/homelab/` and `/es/homelab/` as a Link header fragment, which the vhost's `/homelab/` location appends after `$jmrp_md_alternate` (`add_header Link '<base>$jmrp_md_alternate$jmrp_homelab_preload' always;`). Those two pages bypass the edge Worker, so Cloudflare turns the links into Early Hints. The vhost used to list the three font URLs by hand; the font hashes changed on 2026-11-06 and they 404ed on every visit for two weeks (GEO audit #13, B5). The step fails the build when a homelab page is missing or preloads a file the build lacks; `deploy-live.mjs` separately warns about any stale preload left in the config (see Deployment)
12. `writeNginxManifest()`: writes `manifest.json` after the eight artifacts and never before, so a build that dies partway leaves no manifest and `deploy-live.mjs` delivers nothing
13. `optimizeImages()` + `compressAssets()` **run concurrently** (`Promise.all`): they touch disjoint file sets (PNG re-optimization vs gzip/Brotli over js/css/svg/json/xml/txt/md/jsonld/webmanifest). Both are backed by a content-hash (SHA-256) cache under `.cache/postbuild-png*` / `.cache/postbuild-compression*`, keyed by a config signature so a settings/dependency change invalidates stale cache entries instead of serving them forever.
14. `fixPermissions()`: chown/chmod **of the build output** for Nginx (`www-data`), only if `POSTBUILD_NGINX_SNIPPETS_DIR` is set. Its `chown -R` deliberately cannot reach staging: `rename(2)` carries the source inode's owner and mode, so a staged file owned by `www-data` would arrive in `/etc/nginx` owned by `www-data`.

> **Generated Nginx config never enters the served tree** (2026-09). The build writes all eight artifacts to a staging directory, `/var/lib/jmrp.io/nginx-staged/` by default (`scripts/nginx-staging.mjs`; `os.tmpdir()/jmrp-nginx-staged` when that is not writable): the two header files at the top level, the six `map` files under `maps/`, plus a `manifest.json`, written after all eight, listing exactly what this build produced. Override the location with `POSTBUILD_NGINX_STAGING_DIR`. Staging is outside the repository and reachable by no URL, lives outside `distDir`, on the same filesystem as `/etc/nginx`, which is what makes delivery a true `rename(2)` move instead of a copy. Every artifact carries one `# Build-Stamp: <id>` line in its header comment block, the same id across all eight for a given build, so `ID=$(sed -n 's/^# Build-Stamp: //p' /etc/nginx/snippets/jmrp/security_headers.conf); nginx -T | grep -c "Build-Stamp: $ID"` returns 8 only when the running config loaded all eight from the same build. Until this change the two header files were written into `dist/` and the four maps into the tracked `nginx/` directory; the only file left there is `nginx/handmade_redirects.conf`, hand-written, still tracked and still included by the vhost.
>
> **The build delivers nothing by itself**: `scripts/deploy-live.mjs` MOVES the staged files into `/etc/nginx/snippets/jmrp/` (the six maps into `jmrp/maps/`) after the swap, so `.nginx-staged/` is empty after a successful deploy. The vhost includes the two header files by exact path and the maps through one wildcard `include /etc/nginx/snippets/jmrp/maps/*.conf;`, deliberately: a wildcard matching no file still passes `nginx -t` (measured), whereas an exact include of a missing file is a fatal parse error that refuses to start every vhost on the box. That does not make an emptied `maps/` harmless: the vhost reads `$jmrp_md_alternate` and `$jmrp_homelab_preload`, and a variable no `map` defines is `unknown variable` to `nginx -t` (measured), so a vhost edit that names a map variable must land AFTER the deploy that first delivers its map. A bare `astro build` (which never invokes `deploy-live.mjs` at all), a worktree build or CI (where the production-root guard skips it) leaves the eight files staged and changes nothing Nginx serves: a new post's prefix-less URL keeps 404ing and a new image domain stays CSP-blocked until a real deploy.

> **Publish actions moved out**: delivering `security_headers*.conf` and the generated maps to `/etc/nginx/snippets/jmrp/` + `nginx -t` + reload, and the Cloudflare cache purge, no longer run inside this hook (pre-swap). They now run from `scripts/deploy-live.mjs`, invoked by `pnpm build` *after* `deploy-swap.mjs` has retargeted `dist/`; see Deployment below.

### Vite Plugin: Prefetch Nonce

`vite-plugin-prefetch-nonce.ts` patches Astro's `appendSpeculationRules` to inject nonce on dynamic speculation rules, preventing CSP violations.

### CSP Strategy: Nonce-Only

Nginx replaces `NGINX_CSP_NONCE` placeholder with `$cspNonce` per-request. Two header files, staged in `/var/lib/jmrp.io/nginx-staged/` by the build and delivered to `/etc/nginx/snippets/jmrp/` by `deploy-live.mjs`, where the vhost includes each by exact path:

- `security_headers.conf`: For HTML (nonce in script-src + style-src + strict-dynamic)
- `security_headers_assets.conf`: For static assets (default-src 'none', no nonces)

Additional security headers: HSTS (1 year, `includeSubDomains; preload`), X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, COOP, COEP, CORP, Permissions-Policy (18 features disabled).

---

## Markdown/Rehype Pipeline

### Remark Plugins

- `remarkMermaidBypass`: Transforms `mermaid-render` blocks to `<pre class="mermaid">`

### Rehype Plugins

- `rehypeMermaidSvg` (`scripts/rehype-mermaid-svg.mjs`): draws each diagram with Mermaid in headless Chromium and puts the SVG in the page
- `rehypeRaw`: Allow raw HTML in MDX
- `rehypeExternalLinks`: `rel="external noopener noreferrer"`, `target="_blank"`
- `rehypeLinkDisambiguator`: Auto aria-labels for links with same text but different destinations

### Custom Shiki Language

RouterOS grammar at `src/languages/routeros.tmLanguage.json`. Aliases: `routeros`, `mikrotik`, `rsc`.

---

## Astro Configuration Highlights

```javascript
experimental: { clientPrerender: true, contentIntellisense: true, chromeDevtoolsWorkspace: true }
prefetch: { prefetchAll: true, defaultStrategy: "viewport" }
i18n: { defaultLocale: "en", locales: ["en", "es"] }
build: { inlineStylesheets: "always", concurrency: 2 }  // experimento 2026-08-03: inline elimina el CSS render-blocking; revierte "auto" (PR #378); ver comentario en astro.config.mjs
// Image: remote patterns for Google favicons, responsiveStyles: true
// Vite: chunkSizeWarningLimit: 1000, SSR external: citation-js
// Fonts: Space Grotesk + IBM Plex Sans + IBM Plex Mono via fontsource, optimizedFallbacks: true
```

---

## Internationalization (i18n)

### Architecture

Bilingual support (EN/ES) using Astro's built-in i18n routing with a custom translation layer.

| Layer | File(s) | Purpose |
|-------|---------|---------|
| Config | `src/i18n/config.ts` | `Locale` type, `defaultLocale`, `localeConfig` |
| Translations | `src/i18n/translations/{en,es}/{common,tools}.ts` | All UI strings (~460 keys each in common, ~1350 in tools) |
| Utils | `src/i18n/utils.ts` | `useTranslations()`, `formatDate()`, `pluralize()`, path helpers |
| Barrel | `src/i18n/index.ts` | Re-exports everything |

### URL Structure

- **English (default)**: `/blog/`, `/tools/`, `/cv`, no prefix
- **Spanish**: `/es/blog/`, `/es/tools/`, `/es/cv`, prefixed
- **`hreflang` alternates**: Auto-generated via `getAlternateLinks()` in `BaseHead.astro`
- **Language switcher**: `LanguageSwitcher.astro` in header, uses `useTranslatedPath()`

### Translation Pattern

```astro
---
import { getLangFromUrl, useTranslations } from "@i18n/utils";
const locale = getLangFromUrl(Astro.url);
const t = useTranslations(locale);
---
<nav aria-label={t("aria.mainNav")}>{t("nav.home")}</nav>
<p>{t("ui.backTo", { page: "Blog" })}</p>
```

### Key Functions

| Function | Purpose |
|----------|---------|
| `getLangFromUrl(url)` | Extract locale from URL pathname |
| `useTranslations(locale)` | Returns `t(key, params?)` with fallback to EN |
| `useTranslatedPath(locale)` | Returns `translatePath(path, target?)` for localized URLs |
| `stripLocalePrefix(path)` | Remove `/es/` prefix from paths |
| `getAlternateLinks(pathname, siteUrl)` | Generate hreflang alternate URLs |
| `formatDate(date, locale)` | Locale-aware date formatting via `Intl` |
| `formatNumber(num, locale)` | Locale-aware number formatting via `Intl` |
| `pluralize(count, forms, locale)` | Plural form selection via `Intl.PluralRules` |

### Translation File Structure

```typescript
// src/i18n/translations/en/common.ts
export const common = {
  nav: { home: "Home", blog: "Blog", ... },
  ui: { skipToContent: "Skip to content", backTo: "← Back to {page}", ... },
  aria: { mainNav: "Main Navigation", ... },
  blog: { publishedOn: "Published on {date}", ... },
  seo: { titleSuffix: "JMRP", ... },
  footer: { copyright: "© {year}", ... },
  pages: { projects: { ... }, cv: { ... }, ... },
};
```

### Client-Side i18n

For `<script>` blocks that need translated strings, inject via `data-*` attributes:

```astro
<article data-code-fallback={t("pages.blogPost.codeFallback")}>
  ...
</article>
<script>
  const article = document.querySelector("article");
  const fallback = article?.getAttribute("data-code-fallback") ?? "Code";
</script>
```

### Adding a New Translation Key

1. Add the key to `src/i18n/translations/en/common.ts` (or `tools.ts` for tool-specific)
2. Add the Spanish translation to `src/i18n/translations/es/common.ts` (or `tools.ts`)
3. Use `t("section.key")` in the component
4. For interpolation: `t("key", { param: value })` with `{param}` in the translation string

### Content i18n

Blog posts and tools content **are fully translated**. `src/content/posts/{en,es}/` hold 12 posts each and `src/content/tools/{en,es}/` mirror every tool. Structural parity is enforced: identical FAQ counts, identical `topics` Wikidata Q-ids, and `<TLDRSummary>` on every post in both locales. The translation system additionally covers all UI chrome, navigation, SEO metadata, schemas, and ARIA labels.

---

## Routing

| Route                     | File                                | Purpose                                               |
| ------------------------- | ----------------------------------- | ----------------------------------------------------- |
| `/`                       | `index.astro`                       | Homepage (EN)                                         |
| `/es/`                    | `index.astro`                       | Homepage (ES)                                         |
| `/blog/`                  | `blog/index.astro`                  | Blog listing                                          |
| `/blog/[slug]/`           | `blog/[...slug].astro`              | Blog post (auto-collects all references from content) |
| `/blog/tags/[tag]/`       | `blog/tags/[tag].astro`             | Posts filtered by tag                                 |
| `/cv`                     | `cv.astro`                          | Curriculum Vitae                                      |
| `/projects`               | `projects.astro`                    | Curated open-source projects                          |
| `/homelab`                | `homelab.astro`                     | Self-hosted infrastructure                            |
| `/publications`           | `publications.astro`                | Academic publications (BibTeX)                        |
| `/tools/`                 | `tools/index.astro`                 | Tools index (grouped by category)                     |
| `/tools/[slug]/`          | `tools/[...slug].astro`             | Individual tool page                                  |
| `/tools/categories/[cat]` | `tools/categories/[category].astro` | Tools by category                                     |
| `/404`                    | `404.astro`                         | Error page (noIndex)                                  |
| `/rss.xml`                | `rss.xml.ts`                        | RSS 2.0 feed (custom XML with enclosures, media)      |
| `/site.webmanifest`       | `site.webmanifest.ts`               | PWA manifest                                          |

> All routes above (except RSS, webmanifest, 404) also exist under `/es/` prefix for Spanish.

---

## Testing

### Test Suites (33 spec files)

| Suite                            | Purpose                                                    |
| -------------------------------- | ---------------------------------------------------------- |
| `accessibility.spec.ts`          | Axe-core WCAG 2.2 AA per-page (light + dark themes)        |
| `deep.accessibility.spec.ts`     | Semantic landmarks, keyboard, heading order, copy buttons  |
| `keyboard.accessibility.spec.ts` | Menu, skip link, mobile menu, theme toggle navigation      |
| `tabs.accessibility.spec.ts`     | Zero-JS radio group keyboard nav, FileContent focus        |
| `functional.spec.ts`             | Theme toggle/persistence, mobile menu, per-page functional |
| `integration.spec.ts`            | Cross-page navigation flows, content verification          |
| `security.spec.ts`               | CSP/SRI per-page verification, generated-snippet checks    |
| `seo.spec.ts`                    | Meta tags, OG/Twitter, JSON-LD, robots.txt, RSS, llms.txt  |
| `performance.spec.ts`            | LCP, lazy loading, preloads, reduced motion, broken links  |
| `prerender.spec.ts`              | Speculation rules injection, CSP compliance                |
| `icons.spec.ts`                  | UnoCSS icon consistency per-page                           |
| `content-integrity.spec.ts`      | Frontmatter validation, description length, slug uniqueness |
| `edge-cases.spec.ts`             | 404 handling, malformed URLs, edge inputs                  |
| `i18n.spec.ts`                   | EN/ES routing, translated strings, locale switching        |
| `schema-validation.spec.ts`      | JSON-LD schema correctness per page type                   |
| `tools.functional.spec.ts`       | Interactive tool input/output behavior                     |
| `tools.vectors.<tool>.spec.ts`   | Known-answer vectors, one file per tool (15): expected values come from outside the tool (RFCs, specifications, OpenSSL, Python), never from its own output |
| `contributions.functional.spec.ts` | `/projects/contributions/` summary, ledger and shelf      |
| `ui-components.spec.ts`          | UI component rendering and prop validation                 |
| `global-setup.ts`                | Pre-generates page cache from sitemap for parallel tests   |
| `global-teardown.ts`             | Cleanup after test runs                                    |

### Playwright Config

5 projects: `functional` (Desktop Chrome: functional/integration/seo/prerender/security/icons/i18n/tools/schema/content-integrity/ui-components/edge-cases specs), `performance` (Desktop Chrome, 60s timeout, 1-2 retries; `performance.spec.ts` split out so its LCP/lazy-loading assertions aren't starved by the rest of the suite), `mobile-functional` (Pixel 5: functional + tools specs), `accessibility` (Desktop Chrome, 30s timeout: `accessibility.spec.ts`, axe-core per-page), `a11y-static` (Desktop Chrome, 30s timeout: `deep.accessibility.spec.ts` + `keyboard.accessibility.spec.ts` + `tabs.accessibility.spec.ts`, split out of the `functional` project so `fullyParallel` accessibility runs aren't quadrupled across projects). WebServer: `pnpm astro preview` on port 4321. Permissions: clipboard-read/write.

### Test Utils

- `sitemap.ts`: `getCachedPages()`, `getPagesFromSitemap()`, `getSitemapUrls()`, `filterPagesByLocale()`
- `accessibility.ts`: `aggregateAxeResults()`, report generation
- `filters.ts`: `shouldIgnoreError()` filters expected localhost errors
- `index.ts`: Barrel re-exports
- `types.ts`: Shared test type definitions

---

## Scripts

### Development (`scripts/`)

| Script                          | Purpose                                                 |
| ------------------------------- | ------------------------------------------------------- |
| `run-verify.mjs`                | Full QA pipeline orchestrator                           |
| `verify-icons.mjs`              | UnoCSS icon consistency in dist/                        |
| `csp-reporter.mjs`              | CSP violation receiver + Telegram notifications         |
| `audit-aria-labels.mjs`         | Accessibility name audit on built HTML                  |
| `preview-rss.mjs`               | RSS feed HTML preview                                   |
| `rehype-link-disambiguator.mjs` | Rehype plugin: auto aria-labels for ambiguous links     |
| `remark-mermaid-bypass.mjs`     | Remark plugin: mermaid-render → `<pre class="mermaid">` |
| `run-lighthouse-audit.mjs`      | Lighthouse audits against localhost/production          |
| `rehype-mermaid-svg.mjs`        | Rehype plugin: draws Mermaid diagrams as inline SVG     |
| `test-mermaid.mjs`              | Verify the Mermaid renderer works                       |
| `deploy-swap.mjs`               | Blue/green build dir selection + atomic `dist` symlink swap; files that did not change keep the live build's mtime |
| `deploy-live.mjs`               | Post-swap publish actions: moves the staged Nginx snippets into place + reload, Cloudflare purge, IndexNow/Bing submission, stale-preload notice (production-root guarded) |
| `ghc/rebuild-if-changed.mjs`   | Daily scheduled rebuild (systemd timer) only when the displayed contributions data changed or the last build is > 7 days old; `--dry-run` to inspect |

### CI (`scripts/ci/`)

~14 scripts: bundle analysis, accessibility/Lighthouse/HTML/image/link reports, JSDoc coverage, SonarQube issues, RSS validation, token-sync check, markdown-twin closure check (`check-markdown-twins.mjs`, also invoked from the post-build hook and unit-tested by `check-markdown-twins.test.mjs`), description-list pairing guard (`check-dl-pairing.mjs`, also invoked from the post-build hook), JSON-LD block size guard (`check-jsonld-size.mjs`, also invoked from the post-build hook; `check-schema-ranges.mjs` applies the same 80 KB cap), Schema.org range check (`check-schema-ranges.mjs` + its pinned vocabulary `schema-vocabulary.json` and generator `generate-schema-vocabulary.mjs`), CI dashboard generation, PR comment updates, deployment cleanup. Dead report-formatting scripts (`deploy-report.mjs`, `format-accessibility-report.mjs`, `format-lighthouse-report.mjs`, `format-schema-report.mjs`, `utils/github.mjs`) were removed as unused; the `schema-validation` CI job re-runs `pnpm typecheck` (the `schema-dts` types) and then `node scripts/ci/check-schema-ranges.mjs dist` on the `dist-build` artifact.

---

## CI/CD Pipeline

### Workflow (`.github/workflows/ci.yml`)

```text
ci-setup → build → [parallel quality checks] → [parallel tests] → reporting
```

### Quality Checks (parallel jobs)

`astro check`, Prettier, ESLint, pnpm audit, Stylelint, JSDoc coverage, Lychee (links), CSpell, SonarQube, bundle size, HTML validation, RSS validation, schema validation, image optimization. Since T14, jobs that don't consume the build artifact (`sa-astro`, `sa-prettier`, `sa-eslint`, `sa-audit`, `sa-jsdoc`, `sa-cspell`, `sa-stylelint`) no longer `needs: build`: they run immediately off a shared composite setup action (`.github/actions/setup`), instead of waiting on the production build.

### Tests

Playwright E2E (functional + accessibility + Lighthouse). Accessibility and Lighthouse use `LOCALE_FILTER` env var to split workload by locale (EN/ES) in CI matrices, doubling parallelism.

### SonarCloud Manual Consultation

```bash
# Check open issues and security hotspots
SONAR_PROJECT_KEY=jmrplens_jmrp.io node scripts/ci/get-sonar-issues.mjs

# Run full scanner analysis
pnpm exec sonar-scanner-npm
```

- **Dashboard**: `https://sonarcloud.io/dashboard?id=jmrplens_jmrp.io`
- **Project key**: `jmrplens_jmrp.io` | **Organization**: `jmrplens`
- **Config**: `sonar-project.properties` (sources, exclusions, rule suppressions)
- **IDE**: SonarLint connected mode in `.vscode/settings.json`
- **Script**: `scripts/ci/get-sonar-issues.mjs` queries issues + TO_REVIEW hotspots, checks `NOSONAR` suppressions

---

## Environment Variables

| Variable                        | Context  | Purpose                              |
| ------------------------------- | -------- | ------------------------------------ |
| `PUBLIC_SITE_URL` | Public | Canonical site URL (default `https://jmrp.io`). Resolved ONLY by `scripts/utils/site-url.mjs` (shell > `.env` > default), which feeds `astro.config` `site`, the markdown-twin guard and the link disambiguator |
| `PUBLIC_CF_BEACON_TOKEN`        | Public   | Cloudflare Analytics token           |
| `PRIVATE_CF_API_TOKEN`          | Secret   | Cloudflare API for cache purge       |
| `PRIVATE_CF_EMAIL`              | Secret   | Cloudflare email                     |
| `PRIVATE_CF_ZONE_ID`            | Secret   | Cloudflare zone ID                   |
| `POSTBUILD_NGINX_SNIPPETS_DIR`  | Secret   | Directory the generated Nginx snippets are delivered to (`/etc/nginx/snippets/jmrp`) |
| `POSTBUILD_NGINX_STAGING_DIR`   | Optional | Overrides where the build stages those snippets (default `/var/lib/jmrp.io/nginx-staged`) |
| `POSTBUILD_NGINX_CONFIG_PATH`   | Secret   | Nginx config path for verification   |
| `POSTBUILD_NGINX_CACHE_PATH`    | Secret   | Nginx cache path to clear            |
| `POSTBUILD_NGINX_RELOAD_TIMEOUT`| Secret   | Timeout for Nginx reload (ms)        |
| `POSTBUILD_NGINX_TEST_TIMEOUT`  | Secret   | Timeout for Nginx test (ms)          |
| `GITHUB_TOKEN`                  | Optional | GitHub API rate limit increase       |
| `SONAR_TOKEN`                   | Optional | SonarCloud API token (CI + manual)   |
| `SONAR_PROJECT_KEY`             | Optional | SonarCloud project (`jmrplens_jmrp.io`) |
| `TELEGRAM_BOT_TOKEN`            | Server   | CSP reporter Telegram bot            |
| `TELEGRAM_CHAT_ID`              | Server   | CSP reporter Telegram chat           |
| `LOCALE_FILTER`                 | CI/Test  | Filter test pages by locale (`en` or `es`). Used in accessibility and Lighthouse CI matrices |
| `BING_WEBMASTER_API_KEY`        | Secret   | Bing Webmaster URL Submission API key, used by `deploy-live.mjs` |
| `POSTBUILD_INDEXNOW`            | Optional | Enables IndexNow sitemap submission in `deploy-live.mjs` (unset = skipped) |
| `DEPLOY_LIVE_FORCE`             | Optional | Set to `1` to force `deploy-live.mjs` publish actions outside the production root |
| `DEPLOY_LIVE_PRODUCTION_ROOT`   | Optional | Overrides the production-root guard path in `deploy-live.mjs` (default `/var/www/jmrp.io`) |

> `POSTBUILD_NGINX_SNIPPETS_PATH`, a single *file* path, is retired and ignored by current code, but is deliberately left in the server's `.env`: `.env` is outside git, so a `git revert` would reintroduce the old code without restoring its key and that code skips the Nginx deploy silently.
>
> None of these variables are required for local development. `SONAR_TOKEN` and `SONAR_PROJECT_KEY` are only needed to run the Sonar phase of `pnpm verify` (SonarCloud Analysis + Issues); that phase is skipped automatically when the variables are absent. `deploy-live.mjs`'s publish actions are additionally gated behind the production-root guard (see Deployment).
>
> **Where these come from at deploy time**: the post-build hook runs *inside* `astro build`, so it inherits the `.env`, not because the hook loads anything itself but because Astro's env plugin copies every loaded variable into `process.env` (`node_modules/astro/dist/env/vite-plugin-env.js`: `for (const [key, value] of Object.entries(loadedEnv)) process.env[key] = value`). That is why `post-build.ts` can read `process.env.POSTBUILD_NGINX_SNIPPETS_DIR` with no loader of its own, and why `fixPermissions` runs even when the variable is absent from the shell. `deploy-live.mjs` does **not**: it is a separate Node process spawned after `astro build` exits, so it calls `process.loadEnvFile()` on the project's `.env` itself. Without that it only saw variables exported in the shell, which silently disabled the Nginx header deploy and the Bing submission from the 2026-07-05 refactor until 2026-08-21 (`.env` defined them; the shell did not). `loadEnvFile` never overwrites an already-set variable, so precedence is **shell > `.env`**: exporting a variable as an empty string is how a worktree opts out of an action (e.g. `POSTBUILD_NGINX_SNIPPETS_DIR=` to leave Nginx alone), though the production-root guard already covers the worktree case.

---

## Config Files

### TypeScript Path Aliases (`tsconfig.json`)

```text
@components/* → src/components/*    @assets/*     → src/assets/*
@layouts/*    → src/layouts/*       @utils/*      → src/utils/*
@styles/*     → src/styles/*        @data/*       → src/data/*
@languages/*  → src/languages/*     @src/*        → src/*
@i18n         → src/i18n/index.ts   @i18n/*       → src/i18n/*
```

JSX: `react-jsx` with `jsxImportSource: "preact"`. Extends: `astro/tsconfigs/strict`.

### Prettier (`.prettierrc`)

`semi: true`, `singleQuote: false`, `tabWidth: 2`, `trailingComma: "all"`, `printWidth: 80`, `singleAttributePerLine: true`. Plugin: `prettier-plugin-astro`.

### Stylelint (`.stylelintrc.json`)

Extends: `stylelint-config-standard`, `stylelint-config-recess-order`, `stylelint-config-html`. Rules: kebab-case BEM selectors, `color-named: never`, `max-nesting-depth: 4`.

### ESLint (`eslint.config.mjs`)

12 plugins: `@gorazdo/preact`, `@unocss`, `astro` (recommended + jsx-a11y), `jsdoc`, `no-secrets`, `playwright`, `react-hooks`, `simple-import-sort`, `sonarjs`, `unicorn`, `typescript-eslint`.

---

## Deployment

No Docker. Direct SSG deployment on the production server:

- **Project root**: `/var/www/jmrp.io/`
- **Nginx document root**: `/var/www/jmrp.io/dist/`, a **symlink** to `builds/blue` or `builds/green`, never a real directory; Nginx serves whatever it currently resolves to as `jmrp.io`
- **Build output**: `pnpm build` builds into the *inactive* color dir (`builds/blue` or `builds/green`), then atomically retargets `dist` to it (`scripts/deploy-swap.mjs`: `ln -sfn` + `mv -T`/`rename(2)`), for zero-downtime deploys
- **Live update**: Running `pnpm build` on the server immediately updates the live website: no git push, CI pipeline, or separate deploy step is needed

Steps (`pnpm build` = `scripts/deploy-swap.mjs prepare` → `astro build --outDir <color>` → `scripts/deploy-swap.mjs swap <color>` → `scripts/deploy-live.mjs`):

1. `deploy-swap.mjs prepare` picks and empties the inactive `builds/<color>` dir
2. `astro build --outDir builds/<color>`: includes the pre-build + post-build integrations (see Build System above); the site is fully built but not yet live
3. `deploy-swap.mjs swap builds/<color>`: every file byte-identical to its live copy takes that copy's modification time, then the `dist` symlink is atomically retargeted and the new build is live. Nginx derives ETag and Last-Modified from the modification time, and a build rewrites every file, so without this each deploy made revalidating clients download unchanged files again. Best effort: a file it cannot compare or stamp costs only that file's validators, never the deploy
4. `deploy-live.mjs` runs **after** the swap and performs the publish side effects:
   - MOVES the eight staged snippets from the staging directory into `POSTBUILD_NGINX_SNIPPETS_DIR` (`/etc/nginx/snippets/jmrp/`, the six maps into its `maps/` subdirectory), driven by the build's `manifest.json` rather than a glob, pruning any `maps/*.conf` the manifest does not list; then verifies config (`nginx -t`), reloads Nginx and clears the site's Nginx cache, restoring all eight destinations and parking the rejected content outside staging if anything fails. Any failure here (no manifest, a failed move, a failed `nginx -t`, or a reload whose rollback also fails) is **fatal**: the delivery is undone and `deploy-live.mjs` exits 1, failing `pnpm build`. It can no longer report success having delivered nothing; the only case that prints "skipping" is an unset gating variable. The swap has already happened by then, so the new site stays live with the previous Nginx config. A failed Cloudflare purge also fails `pnpm build` (exit 1), but only after every other publish action has run; `pnpm verify` stops at phase 2 on it, as on any build failure. A move, not a copy: nothing generated survives in staging or in `dist/`
   - Purges the Cloudflare cache via API. A failed purge is fatal but deferred: IndexNow/Bing, the contributions state record and the end-of-deploy notices still run, then `deploy-live.mjs` exits 1 and names the failure. Until the edge TTL runs out, the edge can keep serving the previous HTML, and the previous copy of any other changed file at an unversioned URL; purge by hand from the Cloudflare dashboard (Caching > Configuration > Purge Everything). The beacon's SRI does not depend on the purge, because it is published under a content-addressed path. A purge skipped because `PRIVATE_CF_ZONE_ID`/`PRIVATE_CF_API_TOKEN` are unset is not a failure
   - Submits sitemap URLs to IndexNow and the Bing Webmaster API, only those whose `lastmod` moved since the last announcement (`.cache/url-submission-ledger.json`), plus the six CV PDFs whenever their text changes (`scripts/cv-pdf-entries.mjs` keys each by a hash of its text, since every `build:cv` compile changes the bytes) and `llms.txt` and `llms-full.txt` whenever theirs does (`scripts/llms-text-entries.mjs` hashes the text without the build date, dates written out in words, and download and star counts, which move with no edit). A source that cannot be read costs only its own entries
   - Records the display projection hash of `src/data/ghc/projects-contributions.json` (the dataset this build rendered) in `/var/lib/jmrp.io/ghc/rebuild-state.json`, for the scheduled rebuild below, only when the dataset's `source` is `live`. A dataset built from the committed fixture (`source: "fixture"`, `"gitlab-fixture"` when only the GitLab.com part fell back, or no stamp at all) records `{ source, builtAt, asOf }` with no projection, and the deploy ends with a `NOT LIVE DATA` warning. Non-fatal
   - Ends with a non-fatal notice when `build:cv` left `public/pdf/CV_*.pdf` modified or untracked (and, in the same notice, an uncommitted achievement badge or Credly snapshot: `src/data/credly-badges.json` plus the regenerated `public/identity/person.jsonld`, for which it suggests a `content` commit instead of `chore`) (`git status --porcelain`, only inside a git work tree), with the exact `git add`/`git commit` commands (a `chore` commit, which moves no page date) that bring git in line with production. The PDFs stay in git by author decision (2026-09-30), because CI never compiles LaTeX: commit them after each deploy that prints the notice. The helper is `scripts/cv-pdf-notice.mjs`, deliberately outside `scripts/cv/`, whose `.mjs` files `build-cvs.mjs` hashes as PDF inputs
   - Ends with a non-fatal notice for every `rel=preload` link in this site's Nginx config (`sudo nginx -T`, sections of the vhost that declares `server_name jmrp.io` and of the snippets directory, plus any absolute `https://jmrp.io/` URL) whose file is not in `dist/`, naming the file to edit. It runs only after a successful Nginx delivery. It exists because the hand-written `/homelab/` font preloads 404ed for two weeks unnoticed (GEO audit #13, B5); the helper is `scripts/nginx-preload-guard.mjs`, unit-tested by its `.test.mjs`
5. CSP Reporter runs as separate service (`scripts/csp-reporter.mjs`)

> **Production-root guard**: This repo is checked out in multiple worktrees (production at `/var/www/jmrp.io`, plus any staging worktree) that would deliver into the same Nginx snippets directory and purge the same Cloudflare zone. `deploy-live.mjs` is a no-op (skipped entirely, before doing any work) unless `process.cwd()` matches the production root (default `/var/www/jmrp.io`, override via `DEPLOY_LIVE_PRODUCTION_ROOT`) or `DEPLOY_LIVE_FORCE=1` is set. Individual actions are further gated on their own env vars being present (Nginx deploy on `POSTBUILD_NGINX_SNIPPETS_DIR`, Cloudflare purge on `PRIVATE_CF_ZONE_ID`/`PRIVATE_CF_API_TOKEN`, IndexNow on `POSTBUILD_INDEXNOW`, Bing on `BING_WEBMASTER_API_KEY`).
>
> **First production deploy after merging this branch**: production's `/var/www/jmrp.io/dist` is still a real directory (legacy layout). `deploy-swap.mjs swap` auto-migrates it into `builds/<color>` on first run (rename the real dir out of the way, then symlink in the new build), but that rename-then-symlink isn't atomic as *one* step, so there's a sub-millisecond window where `dist` exists as neither the old dir nor the new symlink. In practice this is negligible, but to eliminate it entirely, pre-convert `dist` to a symlink by hand before the first post-merge build (e.g. `mv dist builds/blue && ln -s builds/blue dist`).
> **No lock for concurrent builds**: nothing prevents two `pnpm build` invocations from racing on `deploy-swap.mjs`; keep deploys serial.

### Scheduled contributions rebuild

`/projects/contributions/`, the build-time blocks of `/projects` and the home "upstream" line are rendered at BUILD time from `src/data/ghc/projects-contributions.json` (pre-build step `scripts/ghc/build-data.mjs`), so they only move when production is rebuilt. The live `PRJ_*` figures on `/projects` are separate (nginx Lua + `jmrp-projects-summary.timer`) and untouched by this. While InfluxDB is off, `scripts/ghc/write-summary.mjs` keeps the last good summary and refreshes only its release tokens, from GitHub's public API (at most once an hour); with GitHub unreachable too, the release lines hide once they are a day old.

- **What runs**: `deploy/systemd/jmrp-contributions-rebuild.timer` (daily 04:30 Europe/Madrid, up to 15 min random delay, `Persistent=true`) starts `jmrp-contributions-rebuild.service`, which runs `node scripts/ghc/rebuild-if-changed.mjs` in `/var/www/jmrp.io` with `/etc/jmrp.io/ghc-read.env`. The unit files live in the repo for review; install them by hand (instructions in the `.service` header).
- **Decision**: it collects a fresh dataset in memory with the build's own `collectDataset`, hashes its **display projection** (`scripts/ghc/rebuild-state.mjs`) and runs `pnpm build` (a full deploy) in four cases: the hash differs from the one recorded for the live build; no state exists; the state says the live build did not render collected data (`source` other than `live`, meaning the fixture was used whole or for its GitLab.com part; reason `not-live`); or the recorded build is older than `GHC_REBUILD_MAX_AGE_DAYS` (default 7). A fifth, outside the projection: Credly lists different badges than the committed `src/data/credly-badges.json` (reason `credly`; an unreachable Credly counts as unchanged). If InfluxDB or GitLab.com cannot be collected it logs and exits without building: 0 while the live build is live data, 1 while it is a fixture build, so the unit shows failed until the site is back on collected data. A rebuild whose own collection fell back to the fixture also exits 1. Never rebuild from the fixture.
- **Projection rule**: ledger items (project, platform, kind, repo, number, state, landed commit, title/redacted, diff size), `issuesByProject`, accepted answers (repo, number), achievements (id, tier name/number, the progress count only where the shelf prints it, and how many times GitLab awarded each one: GitLab can repeat an award, its API returns one node per award, and `shapeGitlabAchievements` folds them into one row with `timesAwarded`, shown as "x2"), highlights (with their summed diff size and language), `contributedTo` membership and order with stars rounded as `formatCompactStars` prints them, the main language, plus the month of the last merge, the projects the /projects strip and the home line select (`scripts/ghc/upstream-strip.mjs`, so a project leaving its 12-month window changes the hash), and the intro/tile counts. Excluded as volatile or stale-tolerant (or no longer displayed: the listing and packaging PRs, whose subpage section went on 2026-10-30): `listingsByOwnProject`, the listing split, `generatedAt`, `asOf`, comment counts, `hoursToMerge` and its medians, `discussionTotals`, `maintenance`, `communityContributors`, `upstreamLandedCommits`, `dependabot`, exact star counts. Change what the pages render from the dataset, change the projection (and its tests) too.
- **Pull requests a project lands itself**: Espressif applies a pull request to its internal repository, pushes the commit and closes the pull request, so GitHub and ghchronicle call it closed (espressif/esp-nimble#134 and #138). `scripts/ghc/landed-prs.mjs` finds them through GitHub's public API, with no token: closed and unmerged, a maintainer's comment names a commit, the account is that commit's author, the commit is in the base or default branch, and it came through no other pull request. `dedupedContributionsCte` in `queries.mjs` then counts them as merged, the one place every figure and the ledger read, and the row links the commit. Verdicts live in `/var/lib/jmrp.io/ghc/landed-prs.json` (override `GHC_LANDED_PRS`), refreshed at most once an hour by the summary timer or a build; when GitHub does not answer, the last ones stand.
- **State**: `/var/lib/jmrp.io/ghc/rebuild-state.json` (override `GHC_REBUILD_STATE`), `{ projectionHash, sections, builtAt, displayChangedAt, source: "live" }`, or `{ source, builtAt, asOf }` with no projection after a build that rendered the fixture (a state with no `source`, written before 2026-09-30, reads as live). `build-data.mjs` stamps the dataset with `displayChangedAt` (unchanged projection keeps the recorded moment, a changed one takes now), and `pageLastmod` folds it into `/projects/` and `/projects/contributions/`, so a data-only rebuild moves their date (git alone never sees the gitignored dataset). Written by `deploy-live.mjs` after every successful production deploy (manual ones included) and by the script after its own build. `node scripts/ghc/rebuild-if-changed.mjs --record-state` records the dataset file on disk by hand; on a dataset not stamped `live` it records it as not live and exits 1.
- **Safety**: skips if any `astro build` process is running and holds the PID lock `/var/lib/jmrp.io/ghc/rebuild.lock` (override `GHC_REBUILD_LOCK`; a lock with a dead PID is stale). A manual `pnpm build` does not take that lock, so do not start one by hand at 04:30-04:45.
- **Live or fixture?**: `jq -r .source src/data/ghc/projects-contributions.json` says `live`, `fixture` or `gitlab-fixture` (`build-data.mjs` stamps every dataset it writes, the fixture copy included; the live/partial choice is `collectedDatasetSource` in `rebuild-state.mjs`). `jq -r .source /var/lib/jmrp.io/ghc/rebuild-state.json` says what the live build rendered.
- **Inspect**: `set -a; . /etc/jmrp.io/ghc-read.env; set +a; node scripts/ghc/rebuild-if-changed.mjs --dry-run` prints the decision and which projection sections changed, without building, locking or writing state. Logs: `journalctl -u jmrp-contributions-rebuild`.
- **Disable**: `systemctl disable --now jmrp-contributions-rebuild.timer`.

---

## Development Commands

```bash
pnpm dev              # Start dev server (port 4321)
pnpm build            # Production build (blue/green symlink swap, then deploy-live.mjs)
pnpm preview          # Preview production build
pnpm verify           # FULL QA pipeline: static → build → dist → Sonar → E2E (run before PR)
pnpm typecheck        # astro check
pnpm lint             # ESLint
pnpm lint:css         # Stylelint
pnpm lint:html        # HTML5 validation (requires build)
pnpm test:e2e         # Playwright tests
pnpm test:e2e --ui    # Playwright interactive mode
pnpm verify-icons     # Check icon consistency
pnpm exec cspell lint . # Spell check (bilingual EN/ES)
pnpm exec prettier --check .  # Format check (runs at end of build)
```

> ⚠️ **CRITICAL**: Stop `astro dev` before running `pnpm verify` or tests. The dev server lacks nonces/SRI, causing security tests to fail.
>
> ```bash
> pkill -f "astro dev" 2>/dev/null; pnpm verify
> ```

### `pnpm verify` Pipeline Detail (`scripts/run-verify.mjs`)

5 phases. The first and third run their steps **concurrently** via `Promise.allSettled`, accumulating every failure instead of stopping at the first one; Build and E2E are always serial:

1. **Static phase (parallel, accumulate)**: never touches `dist/`; any failure here stops the run before the build starts:
   - **Astro Check**: `pnpm typecheck --minimumFailingSeverity warning` (also validates all JSON-LD `@graph` builders against Schema.org via `schema-dts` `satisfies` types, the official Google Schema.org TypeScript vocabulary)
   - **ESLint**: `pnpm lint --max-warnings=0`
   - **Prettier**: `pnpm exec prettier --check .`
   - **Stylelint**: `pnpm lint:css`
   - **Token sync**: `node scripts/ci/check-token-sync.mjs`
   - **Unit tests**: `pnpm test:unit` (`node --test "scripts/**/*.test.mjs"`; also a standalone CI job, `sa-unit`, because phase 2 of this pipeline is a production deploy)
   - **Spelling (CSpell)**: `pnpm exec cspell lint .`
   - **JSDoc Coverage**: `node scripts/ci/calculate-jsdoc-coverage.mjs`
2. **Build phase (serial, hard stop)**: `pnpm run build` (includes pre-build + post-build integrations, blue/green swap, `deploy-live.mjs`); a failure here skips dist-dependent checks, Sonar, and E2E entirely.
3. **Dist phase (parallel, accumulate)**: only reads `dist/`, so failures here are recorded but don't block Sonar/E2E:
   - **ATS: CV Compatibility**: `node scripts/cv/verify-ats.mjs`
   - **HTML5 Validation**: `pnpm lint:html`
   - **Public asset fidelity**: `node scripts/ci/check-public-asset-fidelity.mjs dist` (every `public/` image must reach the build with the same format, dimensions and pixels). On the production host this phase runs after the build has already swapped `dist/`, so treat it as an alarm; the gate is the `image-optimization` CI job.
   - **RSS Feed Validation**: `node scripts/ci/validate-rss.mjs dist`
   - **Schema.org ranges**: `node scripts/ci/check-schema-ranges.mjs dist` (built JSON-LD against the pinned schema.org vocabulary; see the Schema.org validation note)
   - **Software drift**: `node scripts/ci/check-software-drift.mjs` (needs the network, not `dist/`: each project's docs-site `#software` node against `projects.yaml`). Values compare as sets, so array order and a one-item array against a plain value do not count, and the text of `operatingSystem`, `applicationCategory` and `programmingLanguage` is split at its commas ("Windows, Linux, macOS" agrees with `["Linux", "macOS", "Windows"]`; a missing or extra system contradicts). An embedded `publisher` (Kleidos's `#organization`) is compared as one whole node, and a side that lacks it while the other states it contradicts too; it is checked in `check-software-drift.mjs` itself. Exit 1 only for an undeclared contradiction; an unreadable site exits 0 so an offline run does not fail. Declared exceptions (matched by project id and property, with reason and date) live in `scripts/ci/software-drift-decision.mjs` and print as "accepted". Also a step of the CI `schema-validation` job (GEO audit #12, M1; it used to exit 0 whatever it found)
   - **Broken Links (Lychee)**: `lychee --config lychee.toml --exclude-path "(^|/)projects/contributions/index\.html$" --root-dir dist "dist/**/*.html"`. The glob is quoted so lychee expands it recursively: the command runs under `sh` (dash), which has no globstar, and the unquoted form reached only `dist/*/*.html`, 12 of 130 pages (never the home page, a post, a tool or a Spanish subpage) until GEO audit #11. CI's `sa-lychee` quotes it for the same reason (the action runs `eval lychee ${ARGS}` in bash without globstar). The two contributions pages are left out of this external check (the anchor check below still reads them): every external link on them comes from the GitHub and GitLab APIs, and their 400+ gitlab.com merge request links meet GitLab's rate limit, which took a cold run of those two pages alone past 7 minutes (PR #734). CI's `sa-lychee` saves its link cache even when the job fails (separate `actions/cache/restore` and `save` steps) and gives the external step its own 8 minute limit, so the anchor check and the report still run
   - **Internal anchors (Lychee, offline)**: `lychee --config lychee.toml --offline --include-fragments --index-files index.html --root-dir dist "dist/**/*.html"`. Every `#fragment` of an internal link must exist on the page it names; `--index-files index.html` resolves `/about/#x` to the directory's `index.html` (without it: 148 false errors). The same check runs in the CI `sa-lychee` job
4. **Sonar phase (serial, non-blocking)**:
   - **SonarCloud Analysis**: `pnpm exec sonar-scanner-npm` *(conditional: requires `SONAR_TOKEN`; warns but never blocks)*
   - **SonarCloud Issues**: `node scripts/ci/get-sonar-issues.mjs` *(conditional: requires `SONAR_TOKEN`; recorded as a failure at the end but doesn't block E2E)*
5. **E2E phase (serial, always last)**: **Playwright E2E**: `pnpm test:e2e`

> **Schema.org validation** has two layers. `schema-dts` types (`satisfies`) on every schema builder (`BaseHead`, `BlogPost`, `ToolLayout`, `HomePage`, `CVPage`, `PublicationsPage`, `BlogIndex`, `BlogTagPage`) are checked in phase 1, but they cannot see a node that carries an `@id`: TypeScript accepts it as an `IdReference` in any property, which is how GEO audit #10's M2 (`hasPart` holding an `ItemList` and `Service` nodes) got through. `scripts/ci/check-schema-ranges.mjs` checks the output instead. It reads every built page's JSON-LD, resolves bare `{"@id"}` references to the referenced node's type (same page first, then the whole build), and fails when a node value's type (or a parent type) is outside the property's `rangeIncludes`; a `Role` is accepted anywhere. Literals, properties schema.org does not define, and domain mismatches (the deliberate `codeRepository`/`programmingLanguage` on `SoftwareApplication`) are warnings only. The vocabulary is pinned in `scripts/ci/schema-vocabulary.json` (schema.org 30.1) and regenerated deliberately with `scripts/ci/generate-schema-vocabulary.mjs`, whose header has the `curl -4` download command. It runs in phase 3 and in the CI `schema-validation` job.

The final report lists every failed step across all phases (not just the first encountered), so a single run surfaces the complete picture. Phases 3-5 require a prior build. Phase 4 is skipped without `SONAR_TOKEN`. Pre-run cleanup: removes `html-validation.json`, `rss-validation.json`.

---

## Edge Workers (`workers/`)

The three Cloudflare Workers of the zone live in `workers/`: `edge-nonce` (jmrp.io: HTML cached at the edge with a CSP nonce minted per visitor), `edge-nonce-mcp` (the same for mcp.jmrp.io, plus keeping the OAuth callback's code out of every log) and `docs-edge` (in front of GitHub Pages for docs.jmrp.io). `workers/README.md` has what they share and the deploy procedure; each Worker's README has its live version and rollback.

- **Never `wrangler deploy`**: it turns the routes' `request_limit_fail_open` off. Use `wrangler versions upload`, deploy at 0%, test with the `Cloudflare-Workers-Version-Overrides` header, then promote.
- **The free plan allows 100,000 Worker requests a day for the whole account**: check `python3 workers/tools/check_quota.py` before bulk tests on Worker routes.
- `RANGE_SAFE_EXTENSIONS`, `prefersMarkdown` and `twinUrl` are copied across the three Workers and the zone rules, and the type list also lives at the origin as the location regex of `nginx/jmrp_binary_ranges.conf` (six copies); `workers/docs-edge/worker.test.mjs` fails if they diverge.
- **What a Worker records is described by `/privacy`** (jmrp.io and docs.jmrp.io) and mcp.jmrp.io's `/policies`: change them in the same pull request.
- `/homelab/` must never route through a Worker: nginx substitutes its metrics per request.

## Writing Blog Posts

1. Copy `src/content/posts/en/_template.mdx`
2. Rename with numbered prefix: `013-my-post.mdx` (next free `NNN`; `slug` must match the prefix)
3. Update frontmatter: title, slug, publishedDate, tags, description ≤ 155 chars, **plus the GEO fields**: `articleType: "TechArticle"` (guides), `proficiencyLevel`, verified `topics` Q-ids, a genuine `faq`, and `howto` for step-by-step guides
4. Standard opening: a short intro paragraph (the "entradilla"), then **`<TLDRSummary>`** (before the first `##`), then import + use other components
5. Write content with MDX (avoid duplicate heading text: it creates ambiguous ToC anchors)
6. References auto-collected from markdown links + HTML `<a>` tags; the FAQ section, JSON-LD (TechArticle/FAQPage/HowTo + about/mentions), and the `AuthorCard` are **auto-rendered by `BlogPost.astro`** from the frontmatter; do not hand-add them
7. For a Spanish version, mirror to `src/content/posts/es/` with translated `faq` and the SAME `topics` Q-ids

> **Dates are computed, not remembered.** A post's `dateModified` (JSON-LD,
> sitemap `<lastmod>`, the visible "Updated on" line and the markdown twin) is
> `max(publishedDate, updatedDate?, lastVerified.date?, last substantive commit
> touching the file)`, resolved in `src/utils/post-dates.ts`. `updatedDate` is
> now an optional floor, not the source of truth. A commit whose conventional
> type is `build`/`chore`/`ci`/`deps`/`docs`/`i18n`/`perf`/`refactor`/`style`/
> `test` never moves the date; `feat`/`fix`/`content`/`revert`, a breaking
> `type!:`, and an unlabelled subject do. Commits dated on or before the day of
> `publishedDate` are ignored, so a new post is never born already "Updated".
> **A site-wide mechanical pass over MDX must say so**, with a
> `Content-Bump: skip` trailer (or `[skip-bump]` in the subject);
> `Content-Bump: force` is the opposite override. Without the marker, a
> `feat(llms)` sweep that only adds code fences restamps all 24 posts as
> revised and re-submits them to IndexNow.
>
> **The marker has to be typed into the squash box.** Every commit reaches
> `main` as a GitHub squash merge, so only the squash message is in the
> history: a trailer written on a branch commit is discarded at merge time, and
> `[skip-bump]` in the subject means the PR title, which is what the squash
> subject becomes. Historic passes that predate the trailer are listed by SHA in
> `MECHANICAL_COMMITS` in that module; the list is closed, and anything new
> declares itself in its own message.
>
> **Translation bundles over-report (known, procedural).** `/`, `/about/`,
> `/homelab/` and `/projects/contributions/` fold `src/i18n/translations/{en,es}/common.ts`
> into their date, because their copy lives there, so any substantive commit
> to those files restamps all four. #562 added 17 keys used only by two post
> components and moved the dates of eight pages and re-submitted them to
> IndexNow (GEO audit #12, L3). A PR whose only change to `common.ts` is keys
> that no page component of those four consumes (post components, tools, UI
> widgets) must carry `Content-Bump: skip` in the squash box, or use a
> `docs`/`chore`-typed subject. Per-namespace dating was weighed and left out:
> it needs a per-page namespace list that would itself drift. On a pull
> request, the CI job "Page Date Reminder"
> (`scripts/ci/warn-content-bump.mjs`) prints a warning, never a failure,
> when every string changed in `common.ts` belongs to the projects pages
> and no marker is present; it does not see any other namespace.
>
> **The rule is site-wide, not just for posts.** Tool, category, home and
> static pages are dated by `lastCommitDate` in `src/utils/content-date.ts`,
> which asks the same `isSubstantive` question per source file. Until GEO audit
> #8 they took the last commit of any kind, so #497's inert 117-file reformat
> (d88066c, the one later entry in the list) restamped 50 URLs as revised. A
> dependency or formatting PR that touches components needs the marker too.
>
> **Page FAQs are dated per page, not per file.** `src/content/page_faq/{en,es}.yaml`
> hold the pairs of a dozen pages, so no page lists them as a source (any edit
> would restamp all of them). Instead the resolver folds into each page the
> newest substantive commit that changed that page's own block, comparing the
> file before and after each commit (`src/utils/faq-block-dates.ts`, git reads
> in `yamlRevisions`). A substantive commit that only retouched another page's
> block typographically is listed in `TYPOGRAPHIC_FAQ_CHANGES` by hash and
> path, closed like `MECHANICAL_COMMITS` (#664 and /publications/ is the one
> entry).

Full workflow + field reference: the `new-blog-post` skill and `docs/BLOG_POST_GUIDE.md`.

### Component Usage in MDX

````mdx
import Callout from "@components/ui/Callout.astro";
import { Tabs, TabPanel } from "@components/ui/tabs";
import Mermaid from "@components/ui/Mermaid.astro";

<Callout
  type="warning"
  title="Important"
>
  Critical information here.
</Callout>

<Tabs>
  <TabPanel label="Bash">```bash sudo nginx -t ```</TabPanel>
</Tabs>

<Mermaid caption="Request Flow" ariaLabel="Diagram showing request flow">
flowchart LR
    A[Request] --> B{Valid?}
    B -->|Yes| C[Allow]:::success
    B -->|No| D[Block]:::danger
</Mermaid>
````

### Mermaid Node Classes

`.success` (green), `.warning` (yellow), `.danger` (red), `.info` (blue), `.highlight` (purple), `.secondary` (gray).

---

## Accessibility Requirements

### WCAG Compliance

- All images: descriptive `alt` text
- Interactive elements: keyboard accessible
- Color contrast: ≥4.5:1 (AA), ≥7:1 (AAA target)
- No color-only indicators
- Heading hierarchy: h1 → h2 → h3
- ARIA labels for complex widgets
- Focus indicators visible
- `prefers-reduced-motion` support

### Component-Specific

| Component         | Requirement                      |
| ----------------- | -------------------------------- |
| `Mermaid`         | `ariaLabel` required             |
| `Table`           | Semantic `<thead>`, `<th scope>` |
| `TerminalCommand` | `aria-label` for copy button     |
| `Collapsible`     | `aria-expanded` state            |
| `Tabs`            | ARIA tabs pattern                |

---

## SEO System

- **robots.txt**: 17+ AI bots + 6 search engine bots explicitly allowed, Sitemap reference, llms.txt references
- **Sitemap**: Auto-generated with filter (excludes /404, test pages) and `lastmod`
- **RSS**: Custom RSS 2.0 with atom:link, enclosures, media:content/thumbnail, channel image
- **JSON-LD**: @graph pattern on all pages, page-specific schemas (TechArticle/BlogPosting + FAQPage + HowTo + `about`/`mentions` Wikidata topics on posts; SoftwareApplication + FAQPage on tools; ProfilePage, CollectionPage, ScholarlyArticle). Validated by `schema-dts` types on the builders and by `scripts/ci/check-schema-ranges.mjs` on the built output.
- **Meta descriptions**: All ≤ 155 chars, validated by Playwright tests
- **noIndex**: 404 page excluded from indexing
- **llms.txt/llms-full.txt**: LLM context files (llmstxt.org standard)

---

## Anti-Patterns (Avoid)

1. **❌ Inline `<script>` tags**: Breaks CSP, use data attributes or `<script is:inline>` only in app components
2. **❌ Inline styles**: Use UnoCSS classes
3. **❌ getElementById/querySelector in .astro**: Prefer CSS-only or islands pattern
4. **❌ Fixed pixel widths**: Use responsive units (%, rem, ch)
5. **❌ Missing alt text**: Always describe images
6. **❌ Color-only indicators**: Add icons or text
7. **❌ Duplicate icon classes**: UnoCSS handles deduplication
8. **❌ Hardcoded dark mode colors**: Use CSS custom properties
9. **❌ Large bundle dependencies**: Prefer smaller alternatives
10. **❌ Ignoring CLS**: Always size images/embeds
11. **❌ Meta descriptions > 155 chars**: Google truncates, tests enforce this
12. **❌ Preact in tools**: Tools use vanilla JS via `<script is:inline>`. Tool code must never build a `style=""` attribute either (innerHTML or `setAttribute('style')`): the nonce-only CSP blocks `style-src-attr`, and `csp-filters.mjs` classifies such reports as extension-injected. Use the `hidden` attribute (plus a scoped `[hidden]{display:none}` when the class sets `display`) or CSSOM `el.style`
13. **❌ Missing `ariaLabel` on Mermaid**: Required for accessibility
14. **❌ Hardcoded English strings in components**: Use `t()` from `useTranslations()` for all UI text
15. **❌ Editing `public/.well-known/security.txt` without re-signing**: The file is PGP clearsigned. After any edit, re-sign with: `gpg --clearsign --default-key 0A993B268654DBBA52B7E8D3FCF653391E2C91FC public/.well-known/security.txt && mv public/.well-known/security.txt.asc public/.well-known/security.txt`

---

## AI Context Files

### VS Code Copilot (`.github/`)

| File                                     | Purpose                                          |
| ---------------------------------------- | ------------------------------------------------ |
| `.github/copilot-instructions.md`        | Always-on coding conventions                     |
| `.github/instructions/*.instructions.md` | File-scoped instructions (4 files, `applyTo`)    |
| `.github/prompts/*.prompt.md`            | Reusable slash commands (5 files)                |
| `.github/agents/*.agent.md`              | Custom agents: planner, implementer, reviewer    |
| `.github/skills/*/SKILL.md`             | Agent skills: astro-build, accessibility-audit, csp-debug |
| `.github/hooks/*.json`                   | Lifecycle hooks: auto-format, protect-files      |

### Claude Code (`.claude/`)

| File                                     | Purpose                                          |
| ---------------------------------------- | ------------------------------------------------ |
| `.claude/settings.json`                  | Permissions, denied ops, hooks                   |
| `.claude/skills/*/SKILL.md`             | Claude-only skills: `i18n`, `new-blog-post`, `new-component`; `astro-build`, `accessibility-audit`, `csp-debug` are symlinks to `.github/skills/` |
| `.claude/agents/*.agent.md`             | Symlinks to `.github/agents/` (planner, implementer, reviewer) |
| `.claude/rules/*.md`                     | Path-scoped rules (4 files, `paths` frontmatter) |

> **Note**: The shared agents (`.github/agents/`) and Copilot skills (`.github/skills/`) are the single source of truth; `.claude/agents/` and the matching `.claude/skills/` entries are **symlinks** to them, so Copilot and Claude Code share the same files (no duplication). The agent frontmatter is cross-compatible (`name`, `description`, `model`); it intentionally omits `tools:` so agents **inherit all tools** (no restrictions), and the Copilot-only `handoffs:` key is ignored by Claude Code.

### Cross-Platform

| File                                     | Purpose                                          |
| ---------------------------------------- | ------------------------------------------------ |
| `CLAUDE.md`                              | Primary AI context (this file): VS Code + Claude Code |
| `CLAUDE.local.md`                        | Personal overrides (gitignored)                  |
| `src/components/ui/AGENTS.md`            | UI component quick reference for agents          |
| `src/components/apps/AGENTS.md`          | Interactive tools reference for agents           |

### Documentation

| File                                     | Purpose                                          |
| ---------------------------------------- | ------------------------------------------------ |
| `docs/BLOG_POST_GUIDE.md`               | Blog writing guide                               |
| `docs/ACCESSIBILITY_GUIDE.md`           | Accessibility requirements                       |
| `docs/I18N_GUIDE.md`                    | Internationalization guide                       |
| `docs/CSP_REPORTER.md`                  | CSP violation reporter documentation             |
| `public/llms.txt`                        | LLM site context (llmstxt.org)                   |
| `public/llms-full.txt`                   | Detailed LLM context                             |
| `AI_CONFIG_TASKS.md`                     | AI configuration task checklist                  |
