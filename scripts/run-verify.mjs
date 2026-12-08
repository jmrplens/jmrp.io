/**
 * Quality Assurance Orchestrator (Verify)
 *
 * This script runs the full suite of quality checks for the project.
 * It replaces the long and complex 'verify' script in package.json.
 *
 * Pipeline shape (five phases):
 *   1. Static phase: Astro Check, ESLint, Prettier, Stylelint, Token sync,
 *      unit tests, CSpell, JSDoc coverage. These never touch `dist/`, so they
 *      all run concurrently via `Promise.allSettled`, accumulating every
 *      failure. If any of them fail, the whole run stops here (report + exit
 *      1): the production build never starts.
 *   2. Build phase: `pnpm run build`, in series. A build failure stops the
 *      run immediately (nothing after it can run without `dist/`).
 *   3. Dist phase: ATS, HTML5 validation, projects tokens, public assets,
 *      CV figures, RSS feed, Schema.org ranges, Lychee (external links, and
 *      internal anchors offline). These only read `dist/`, so they also run
 *      concurrently, accumulating failures.
 *   4. Sonar phase: kept serial and non-blocking, exactly as before:
 *      the scanner step only warns on failure, and the issues step is
 *      recorded as a failure but never blocks subsequent steps.
 *   5. E2E phase: Playwright, in series, always last.
 *
 * The final report lists every failed step gathered across all phases (not
 * just the first one encountered), so a single run surfaces the complete
 * picture instead of requiring one fix-and-rerun cycle per failure.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";

// Load environment variables from .env if present
try {
  if (fs.existsSync(".env")) {
    process.loadEnvFile(".env");
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[Verify] Warning: Failed to load .env file: ${message}`);
}

// ANSI colors for pretty output
const colors = {
  reset: "\u{1B}[0m",
  bright: "\u{1B}[1m",
  green: "\u{1B}[32m",
  yellow: "\u{1B}[33m",
  red: "\u{1B}[31m",
  cyan: "\u{1B}[36m",
  magenta: "\u{1B}[35m",
};

/**
 * @typedef {object} StepResult
 * @property {string} name - Step name, as passed to {@link runStep}.
 * @property {boolean} success - Whether the step passed (or was skipped).
 * @property {boolean} [skipped] - Whether the step's condition was falsy.
 * @property {number|null} [status] - Process exit code (`null` if it never
 *   spawned, e.g. command not found).
 * @property {string} [output] - Captured stdout+stderr (only present when
 *   `stream` is false).
 */

/**
 * Runs a single verification step as a child process and resolves with its
 * outcome: it never rejects and never throws synchronously, so it composes
 * cleanly with `Promise.allSettled` for parallel phases. In particular, a
 * `condition` function that throws is caught and reported as a failed step
 * rather than escaping the (synchronous) `Array.prototype.map` call in
 * {@link runParallel}, which would otherwise abort the remaining steps in
 * that batch before they even ran.
 *
 * Two output modes:
 * - `stream: false` (default): output is captured silently and only
 *   printed if the step fails. Required for steps that run concurrently
 *   with others, so their output doesn't interleave.
 * - `stream: true`: output is inherited live (used for the single, serial
 *   Build and E2E steps, where seeing progress matters more than avoiding
 *   interleaving).
 *
 * @param {string} name - Human-readable step name for logging.
 * @param {string} command - Shell command to execute.
 * @param {{condition?: boolean|(() => boolean), stream?: boolean}} [options]
 * @returns {Promise<StepResult>}
 */
function runStep(name, command, options = {}) {
  const { stream = false } = options;
  let condition;
  try {
    condition = options.condition ?? true;
    if (typeof condition === "function") condition = condition();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `${colors.red}❌ ${name} failed! condition() threw: ${message}${colors.reset}\n`,
    );
    return Promise.resolve({
      name,
      success: false,
      status: null,
      output: message,
    });
  }

  if (!condition) {
    console.log(
      `${colors.yellow}⏭ Skipping ${name} (condition not met)${colors.reset}`,
    );
    return Promise.resolve({ name, success: true, skipped: true });
  }

  console.log(
    `${colors.cyan}🚀 Running ${colors.bright}${name}${colors.reset}...`,
  );
  console.log(`${colors.reset}   ${command}`);

  const start = Date.now();

  return new Promise((resolve) => {
    const child = spawn(command, {
      shell: true,
      stdio: stream ? "inherit" : ["ignore", "pipe", "pipe"],
    });

    let output = "";
    if (!stream) {
      child.stdout?.on("data", (chunk) => (output += chunk.toString()));
      child.stderr?.on("data", (chunk) => (output += chunk.toString()));
    }

    child.on("error", (error) => {
      const duration = ((Date.now() - start) / 1000).toFixed(2);
      console.error(
        `${colors.red}❌ ${name} failed to start! (${duration}s)${colors.reset}`,
      );
      console.error(error.message);
      resolve({ name, success: false, status: null, output });
    });

    child.on("close", (code) => {
      const duration = ((Date.now() - start) / 1000).toFixed(2);
      if (code === 0) {
        console.log(
          `${colors.green}✅ ${name} passed! (${duration}s)${colors.reset}\n`,
        );
        resolve({ name, success: true, status: code, output });
        return;
      }

      console.error(
        `${colors.red}❌ ${name} failed! (${duration}s)${colors.reset}`,
      );
      if (!stream && output) {
        console.error(`${colors.reset}--- ${name} output ---`);
        console.error(output);
      }
      console.error("");
      resolve({ name, success: false, status: code, output });
    });
  });
}

/**
 * Runs a group of steps concurrently, capturing every outcome regardless of
 * individual failures.
 *
 * @param {{name: string, command: string, condition?: boolean|(() => boolean)}[]} stepDefs
 * @returns {Promise<StepResult[]>}
 */
async function runParallel(stepDefs) {
  const settled = await Promise.allSettled(
    stepDefs.map((s) => runStep(s.name, s.command, { condition: s.condition })),
  );
  return settled.map((result, i) =>
    result.status === "fulfilled"
      ? result.value
      : {
          name: stepDefs[i].name,
          success: false,
          status: null,
          output: String(result.reason),
        },
  );
}

/**
 * Prints the final pass/fail banner, listing every failed step gathered so
 * far (not just the first one).
 *
 * @param {StepResult[]} failedSteps
 * @param {string} duration - Elapsed seconds, formatted.
 * @returns {boolean} `true` when there were no failures.
 */
function printSummary(failedSteps, duration) {
  console.log(
    `${colors.magenta}${colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${colors.reset}`,
  );
  if (failedSteps.length === 0) {
    console.log(
      `${colors.green}${colors.bright}✨ ALL CHECKS PASSED SUCCESSFULLY! (${duration}s)${colors.reset}`,
    );
    return true;
  }
  console.error(
    `${colors.red}${colors.bright}💥 VERIFICATION FAILED! (${duration}s)${colors.reset}`,
  );
  console.error(`${colors.red}   Failed steps (${failedSteps.length}):`);
  for (const step of failedSteps) {
    const statusSuffix =
      step.status === null || step.status === undefined
        ? ""
        : ` (exit ${step.status})`;
    console.error(
      `${colors.red}   - ${step.name}${statusSuffix}${colors.reset}`,
    );
  }
  return false;
}

/**
 * Main verification suite orchestrator. Runs the static, build, dist, Sonar
 * and E2E phases in order and prints a final report.
 *
 * @returns {Promise<boolean>} `true` if all checks pass, `false` otherwise.
 */
async function runVerify() {
  const startTime = Date.now();
  const elapsed = () => ((Date.now() - startTime) / 1000).toFixed(2);

  console.log(
    `\n${colors.magenta}${colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${colors.reset}`,
  );
  console.log(
    `${colors.magenta}${colors.bright}🔍 Starting Project Verification Suite${colors.reset}`,
  );
  console.log(
    `${colors.magenta}${colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${colors.reset}\n`,
  );

  // --- Phase 1: static analysis (parallel, accumulate ALL failures) ---
  const staticStepDefs = [
    {
      name: "Static: Astro Check",
      command: "pnpm typecheck --minimumFailingSeverity warning",
    },
    { name: "Static: ESLint", command: "pnpm lint --max-warnings=0" },
    { name: "Static: Prettier", command: "pnpm exec prettier --check ." },
    { name: "Lint: CSS (Stylelint)", command: "pnpm lint:css" },
    {
      name: "Lint: Identity sync",
      command: "node scripts/ci/build-identity.mjs --check",
    },
    {
      name: "Lint: Project list sync",
      command: "node scripts/ci/build-projects.mjs --check",
    },
    {
      name: "Lint: Token sync",
      command: "node scripts/ci/check-token-sync.mjs",
    },
    {
      name: "Lint: Homelab probe sync",
      command: "node scripts/ci/check-homelab-probe.mjs",
    },
    // node:test units for the scripts/ helpers. They never touch dist/, so they
    // belong in the static phase. NOTE: on this host `pnpm verify` phase 2 is a
    // production deploy, so this is not the cheap way to run them; the
    // `sa-unit` CI job is. Both are required.
    { name: "Static: Unit tests", command: "pnpm test:unit" },
    { name: "Lint: Spelling (CSpell)", command: "pnpm exec cspell lint ." },
    {
      name: "Lint: JSDoc Coverage",
      command: "node scripts/ci/calculate-jsdoc-coverage.mjs",
    },
  ];

  const staticResults = await runParallel(staticStepDefs);
  const staticFailed = staticResults.filter((r) => !r.success);
  if (staticFailed.length > 0) {
    console.error(
      `${colors.red}${colors.bright}💥 Static phase failed: build was NOT started.${colors.reset}`,
    );
    return printSummary(staticFailed, elapsed());
  }

  const failedSteps = [];

  // --- Phase 2: build (serial, hard stop on failure) ---
  const buildResult = await runStep(
    "Build: Production Build",
    "pnpm run build",
    {
      stream: true,
    },
  );
  if (!buildResult.success) {
    failedSteps.push(buildResult);
    console.error(
      `${colors.red}${colors.bright}💥 Build failed: dist-dependent checks, Sonar and E2E were skipped.${colors.reset}`,
    );
    return printSummary(failedSteps, elapsed());
  }

  // --- Phase 3: dist-dependent checks (parallel, accumulate) ---
  const distStepDefs = [
    {
      name: "ATS: CV Compatibility",
      command: "node scripts/cv/verify-ats.mjs",
    },
    { name: "Lint: HTML5 Validation", command: "pnpm lint:html" },
    {
      // PRJ_* tokens in the build vs the summary's declared keys, no token
      // leaked outside /projects, and (on the server) the served summary.
      name: "Lint: Projects token sync",
      command: "node scripts/ci/check-projects-tokens.mjs dist",
    },
    {
      // Does the build still publish the image that is in public/? The
      // optimizer's cache is keyed by path, so a replaced file can be served
      // from the blob of the one it replaced (see pre-build/image-cache.ts).
      // On the production host this phase runs AFTER the swap, so it is an
      // alarm here and a gate in CI (`sa-unit` + `image-optimization`).
      name: "Lint: Public asset fidelity",
      command: "node scripts/ci/check-public-asset-fidelity.mjs dist",
    },
    {
      // /cv/ promises the page and the six PDFs never disagree; this reads
      // the built page and the built PDFs and compares their badges.
      name: "Lint: CV figures",
      command: "node scripts/ci/check-cv-figures.mjs dist",
    },
    {
      name: "Lint: RSS Feed",
      command: "node scripts/ci/validate-rss.mjs dist",
    },
    {
      // schema-dts (`satisfies` on the builders, checked by Astro Check
      // above) types the JSON-LD, but accepts any node with an `@id` as an
      // IdReference, so a wrong type in a property's range goes through
      // (GEO audit #11, B10). This checks the built output against the
      // pinned schema.org vocabulary instead.
      name: "Lint: Schema.org ranges",
      command: "node scripts/ci/check-schema-ranges.mjs dist",
    },
    {
      // Needs the network, not dist/ (it reads each project's docs site), but
      // it lives here because this phase accumulates failures. Exits 1 only
      // for an undeclared contradiction; an unreadable site exits 0 (GEO
      // audit #12, M1).
      name: "Lint: Software drift",
      command: "node scripts/ci/check-software-drift.mjs",
    },
    {
      // Both Lychee steps quote their glob so lychee expands it recursively.
      // The command runs under `sh` (dash here), which has no globstar: an
      // unquoted `dist/**/*.html` reached only `dist/*/*.html`, 12 of the
      // 130 pages, so the home page, every post, every tool and every
      // Spanish subpage went unchecked (GEO audit #11).
      // The contributions pages are left to the anchor check below: every
      // external link on them comes from the GitHub and GitLab APIs, and
      // their 400+ gitlab.com merge request links meet its rate limit, which
      // took a cold run past 7 minutes (PR #734). Same exclusion as CI.
      name: "Lint: Broken Links (Lychee)",
      command: String.raw`lychee --config lychee.toml --exclude-path "(^|/)projects/contributions/index\.html$" --root-dir dist "dist/**/*.html"`,
    },
    {
      // Every `#fragment` of an internal link must exist on the page it
      // names (a table of contents entry pointing at a heading that was
      // renamed or never rendered). Offline, so it reads only `dist/`.
      // `--index-files index.html` resolves `/about/#x` to the directory's
      // index.html, without which every such fragment is a false error.
      name: "Lint: Internal anchors (Lychee, offline)",
      command:
        'lychee --config lychee.toml --offline --include-fragments --index-files index.html --root-dir dist "dist/**/*.html"',
    },
  ];

  const distResults = await runParallel(distStepDefs);
  failedSteps.push(...distResults.filter((r) => !r.success));

  // --- Phase 4: Sonar (serial, non-blocking, unchanged behavior) ---
  const sonarScanResult = await runStep(
    "Security: SonarCloud Analysis",
    "pnpm exec sonar-scanner-npm",
    { condition: () => !!process.env.SONAR_TOKEN },
  );
  if (!sonarScanResult.success && !sonarScanResult.skipped) {
    // Security: SonarCloud Analysis is just the upload phase now. The actual
    // failure logic is handled by "Analyze: SonarCloud Issues" below, so this
    // step never blocks the run; it only warns.
    console.warn(
      `${colors.yellow}⚠️ ${sonarScanResult.name} finished with warnings, continuing...${colors.reset}`,
    );
  }

  const sonarIssuesResult = await runStep(
    "Analyze: SonarCloud Issues",
    "node scripts/ci/get-sonar-issues.mjs",
    // Project key falls back to sonar-project.properties, so SONAR_TOKEN alone
    // is enough to gate this step.
    { condition: () => !!process.env.SONAR_TOKEN },
  );
  if (!sonarIssuesResult.success) {
    // Recorded as a failure at the end, but must not block E2E.
    failedSteps.push(sonarIssuesResult);
  }

  // --- Phase 5: E2E (serial, always last) ---
  const e2eResult = await runStep("Tests: Playwright E2E", "pnpm test:e2e", {
    stream: true,
  });
  if (!e2eResult.success) failedSteps.push(e2eResult);

  return printSummary(failedSteps, elapsed());
}

// Ensure reports are cleaned before starting
try {
  const reportFiles = ["html-validation.json", "rss-validation.json"];
  for (const f of reportFiles) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[Verify] Warning: Pre-run cleanup failed: ${message}`);
}

try {
  const success = await runVerify();
  process.exit(success ? 0 : 1);
} catch (error) {
  console.error(error);
  process.exit(1);
}
