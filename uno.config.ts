/**
 * UnoCSS Configuration
 *
 * Scans all source and content files for icon patterns.
 * Custom extractor ensures icons in YAML/MDX/TS are detected even without 'i-' prefix.
 */
import { readdirSync, readFileSync } from "node:fs";

import { defineConfig, presetIcons, presetWind4 } from "unocss";

const iconCollections = [
  "fa-solid",
  "fa-brands",
  "mdi",
  "logos",
  "simple-icons",
  "vscode-icons",
  "devicon",
  "tabler",
  // Local, not an @iconify-json package. See `vendoredIcons` below.
  "vendored",
];

/** Where the vendored brand marks live, with their provenance record. */
const VENDORED_DIR = "src/icons/vendored/";

/**
 * The `vendored` icon collection: third-party brand marks committed to this
 * repository because Iconify does not carry them, normalized to the same shape
 * as the Iconify ones (one 24-unit viewBox, currentColor, no sizing attrs).
 * Provenance for every file is in `<VENDORED_DIR>/provenance.json` and the
 * shape invariants are enforced by scripts/ci/vendored-icons.test.mjs.
 *
 * `presetIcons` takes a collection as a plain `name -> raw SVG` record, which
 * is why this needs no loader package. `FileSystemIconLoader` from
 * `@iconify/utils` would do the same job, but that package is only a
 * TRANSITIVE dependency here (present at @iconify/utils@3.1.5 under unocss,
 * not resolvable from the repo root), so importing it would be an undeclared
 * dependency that a hoisting change could break.
 *
 * Named `vendored` so the origin of a mark is legible in the markup itself:
 * `i-vendored:glama` is visibly not an Iconify collection.
 *
 * @returns Icon id (the file's basename) to its SVG source.
 */
function vendoredIcons(): Record<string, string> {
  const dir = new URL(VENDORED_DIR, import.meta.url);
  return Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file.endsWith(".svg"))
      .map((file) => [
        file.replace(/\.svg$/, ""),
        readFileSync(new URL(file, dir), "utf8"),
      ]),
  );
}

/**
 * Bare Iconify ids authored as `icon:` values in a source file, returned as
 * `i-`-prefixed utility names.
 *
 * Accepts the YAML form (`icon: simple-icons:npm`) and the TS one
 * (`icon: "simple-icons:torproject"`), because the two rosters that need this
 * are written in the two languages.
 *
 * @param relativePath - Source file to read, relative to this config.
 * @returns Utility class names to safelist.
 */
function authoredIcons(relativePath: string): string[] {
  const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
  return [...source.matchAll(/\bicon:\s*"?([a-z0-9-]+:[a-z0-9-]+)"?/g)].map(
    (match) => `i-${match[1]}`,
  );
}

export default defineConfig({
  content: {
    filesystem: [
      "src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue,yaml,yml}",
    ],
  },
  extractors: [
    {
      name: "icon-extractor",
      extract(context) {
        const content = context.code;
        const icons = new Set<string>();
        const collectionsPattern = iconCollections.join("|");
        // Regex to find "collection:name" or i-collection:name
        const regex = new RegExp(
          String.raw`\b(${collectionsPattern}):([a-z0-9-]+)\b`,
          "gi",
        );

        let match;
        while ((match = regex.exec(content)) !== null) {
          icons.add(`i-${match[1].toLowerCase()}:${match[2].toLowerCase()}`);
        }
        return icons;
      },
    },
  ],
  safelist: [
    // Icons authored as data rather than as a literal class. In both files the
    // consumer builds the class at runtime as `i-${entry.icon}`, so neither
    // the Vite-side extractor nor the `content.filesystem` scan above ever
    // produces those utilities: the class ships in the HTML and resolves to
    // nothing. Reading the rosters here keeps a NEW entry's icon working with
    // no hand-maintained list (/cv solves the same problem with a block of
    // literal <span>s).
    //
    // The homelab roster earned its way in: moving those arrays out of
    // `HomelabPage.astro` into a plain `.ts` module silently dropped
    // `i-simple-icons:torproject` from the generated CSS (the only icon on
    // that page used nowhere else) and shipped four invisible Tor cards.
    ...authoredIcons("src/content/profile/projects.yaml"),
    ...authoredIcons("src/components/homelab/inventory.ts"),
    // Same problem, third roster: the /projects/ listings popover builds
    // `i-${listing.icon}` from a host-keyed map, so a directory reachable only
    // through `sameAs` has its icon in no source file as a literal class.
    // Measured by removing this line: `i-simple-icons:docker`,
    // `i-mdi:microsoft-windows`, `i-simple-icons:doi` and
    // `i-simple-icons:cursor` then reach 0 of the 128 built pages while their
    // classes still ship in the HTML of /projects/ and /es/projects/.
    ...authoredIcons("src/utils/project-listings.ts"),
    // Footer custom_social icons (dynamically generated from socials.yaml)
    "i-mdi:key",
    "i-tabler:award",
    "i-simple-icons:mikrotik",
    "i-mdi:file-outline",
    "i-mdi:file-cog-outline",
    "i-mdi:file-settings-outline",
    "i-mdi:code-json",
    "i-mdi:xml",
    "i-mdi:database",
    // Timeline component icons (dynamically generated)
    "i-mdi:circle-medium",
    "i-mdi:check-circle",
    "i-mdi:alert-circle",
    "i-mdi:close-circle",
    "i-mdi:help-circle",
    "i-mdi:star",
    // BrowserSupport component icons
    "i-logos:chrome",
    "i-logos:firefox",
    "i-logos:safari",
    "i-logos:microsoft-edge",
    "i-logos:opera",
    // LanguageSwitcher icon
    "i-tabler:language",
    // FileDownload component (icon chosen dynamically from file extension)
    "i-mdi:file-download-outline",
    "i-devicon:python",
    "i-devicon:typescript",
    "i-mdi:language-c",
    "i-mdi:bash",
    "i-mdi:file-delimited-outline",
    "i-mdi:language-markdown",
  ],
  presets: [
    presetWind4({
      // Disable built-in reset styles that override our custom typography in global.css
      preflights: {
        reset: false,
      },
    }),
    presetIcons({
      prefix: "i-",
      collections: {
        vendored: vendoredIcons(),
      },
      extraProperties: {
        display: "inline-block",
        "vertical-align": "middle",
      },
    }),
  ],
});
