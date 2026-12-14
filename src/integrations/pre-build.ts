import path from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";
import { loadEnv } from "vite";

import { refreshCredlySnapshot } from "../../scripts/credly/badges.mjs";
import { setupCfBeacon } from "./pre-build/beacon.js";
import { ensureDownloadsData, setupDownloads } from "./pre-build/downloads.js";
import {
  ensureGhcProjectsData,
  refreshDevProjectsSummary,
  setupGhcProjectsData,
} from "./pre-build/ghc-projects.js";
import { pruneStaleOptimizedImageCache } from "./pre-build/image-cache.js";
import { timed } from "./timing.js";

/**
 * Creates the jmrp-pre-build Astro integration.
 *
 * This integration ensures that external assets required for the build
 * (like the Cloudflare beacon and download totals) are downloaded and ready,
 * and that the optimized-image cache cannot serve a blob derived from bytes
 * or encoder settings that no longer apply.
 *
 * @param imageOptimizer - The `ViteImageOptimizer` cache location and the
 *   exact options object it is configured with, both taken from
 *   `astro.config.mjs` so the guard and the plugin share one source of truth.
 * @returns The Astro integration definition.
 */
export default function preBuildIntegration(imageOptimizer: {
  cacheDir: string;
  options: Record<string, unknown>;
}): AstroIntegration {
  // Captured from the resolved config rather than assumed, so a future
  // `publicDir` override cannot silently make the guard check nothing.
  let publicDir = path.resolve(process.cwd(), "public");

  return {
    name: "jmrp-pre-build",
    hooks: {
      "astro:config:setup": async ({ command, logger }) => {
        // Load environment variables using Vite's helper
        const env = loadEnv(
          command === "dev" ? "development" : "production",
          process.cwd(),
          "",
        );

        logger.info(`Environment initialization: [${command}]`);

        try {
          // The download totals are generated, not tracked, and two pages
          // import the file statically, so it has to exist for EVERY command
          // that resolves modules, `astro check` and `astro dev` included, not
          // just for the build that refreshes it. This writes a zeroed file
          // only when there is none at all, and never touches the network.
          ensureDownloadsData(logger);
          // Same reasoning, for the /projects contributions dataset: both
          // ProjectsPage.astro and ContributionsPage.astro import it
          // statically.
          ensureGhcProjectsData(logger);

          // Only fetch the beacon + the real download totals when building for
          // production. The beacon keeps its committed baseline on failure;
          // the totals keep whatever copy the host already had.
          if (command === "build") {
            await timed("setupCfBeacon", logger, () =>
              setupCfBeacon(env.PUBLIC_CF_BEACON_TOKEN, logger),
            );
            await timed("setupDownloads", logger, () =>
              setupDownloads(logger, env.GITHUB_TOKEN),
            );
            await timed("setupGhcProjectsData", logger, () =>
              setupGhcProjectsData(logger),
            );
            // Before Vite loads anything: the shelf and every #person read
            // the snapshot, and public/identity/person.jsonld, which this
            // regenerates when a badge appears, is copied at the end.
            await timed("refreshCredlyBadges", logger, () =>
              refreshCredlySnapshot({
                log: (line) => logger.info(line.trim()),
                warn: (line) => logger.warn(line.trim()),
              }),
            );
          } else if (command === "dev") {
            // Best-effort refresh of the LIVE summary so the `PRJ_*`
            // substitution Vite plugin has real numbers, never blocking and
            // never part of a production build (see the function's doc
            // comment).
            await timed("refreshDevProjectsSummary", logger, () =>
              refreshDevProjectsSummary(logger),
            );
          }

          // Always setup icons detection to ensure UnoCSS finds them
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          logger.error(`Initialization failure: ${message}`);

          // In dev mode, we don't want to crash the whole process for pre-build failures
          if (command === "dev") {
            logger.warn("Continuing in development mode despite errors...");
            return;
          }
          throw error instanceof Error ? error : new Error(message);
        }

        logger.info("Initialization completed.");
      },

      "astro:config:done": ({ config }) => {
        publicDir = fileURLToPath(config.publicDir);
      },

      // Before Vite runs, so the image optimizer either hits a cache blob
      // certified against the bytes currently in public/ and the settings in
      // force, or misses and re-encodes. Never fires for `astro dev`.
      "astro:build:start": async ({ logger }) => {
        await timed("pruneOptimizedImageCache", logger, () =>
          pruneStaleOptimizedImageCache(
            {
              publicDir,
              cacheDir: path.resolve(process.cwd(), imageOptimizer.cacheDir),
              options: imageOptimizer.options,
            },
            logger,
          ),
        );
      },
    },
  };
}
