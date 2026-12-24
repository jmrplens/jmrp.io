/**
 * Known-answer vectors for the CSP builder.
 *
 * The rating and the warnings must follow the policy a browser enforces. The
 * expectations come from CSP Level 3: a nonce makes browsers ignore
 * 'unsafe-inline' (section 6.7.3.2), 'strict-dynamic' makes them ignore host
 * and scheme sources for scripts (section 8.2), and nothing cancels
 * 'unsafe-eval'. A path that does not end in "/" allows one exact URL (section
 * 6.7.2.12). The public CDNs are the ones Google's CSP Evaluator lists as
 * allowlist bypasses, plus unpkg, which serves any npm package.
 */
// cspell:locale es,en
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const NONCE_PLACEHOLDER = "{RANDOM}";

/** The parts of the builder that the vectors read and drive. */
function builder(page: Page) {
  const root = page.locator("[data-csp-id]");
  return {
    output: root.locator(".csp-output code"),
    file: root.locator(".csp-output-file"),
    rating: root.locator(".csp-rating-badge"),
    warnings: root.locator(".csp-warnings"),
    alerts: root.locator(".csp-warning-warning"),
    format: root.locator(".csp-format-select"),
    preset: (id: string) => root.locator(`[data-preset="${id}"]`),
    item: (directive: string) =>
      root.locator(".csp-item").filter({
        has: page.locator(`.csp-checkbox[data-directive="${directive}"]`),
      }),
    copy: root.locator(".csp-copy-btn"),
    edit: root.locator('.csp-edit-btn[data-for="script-src"]'),
    source: root.locator('.csp-custom-input[data-directive="script-src"]'),
  };
}

/** Adds one custom source to script-src through the page's own controls. */
async function addScriptSource(page: Page, source: string) {
  const csp = builder(page);
  await csp.edit.click();
  await csp.source.fill(source);
  await csp.source.press("Enter");
  await expect(csp.output).toContainText(source);
}

test.describe("CSP builder vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/tools/csp-builder/");
  });

  test("the default policy has no security alert", async ({ page }) => {
    const csp = builder(page);
    await expect(csp.rating).toHaveText("A+ Strict");
    await expect(csp.alerts).toHaveCount(0);
  });

  // Any of these lets an injected script tag load code from anywhere.
  for (const source of ["*", "https:", "HTTPS:", "data:", "https://*", "*:*"]) {
    test(`${source} in script-src is rated weak`, async ({ page }) => {
      await addScriptSource(page, source);
      const csp = builder(page);
      await expect(csp.rating).toHaveText("D Weak");
      await expect(csp.alerts).toHaveCount(1);
      await expect(csp.alerts).toContainText(source);
    });
  }

  for (const host of [
    "https://cdn.jsdelivr.net",
    "https://unpkg.com",
    "https://cdnjs.cloudflare.com",
    "https://ajax.googleapis.com",
    "https://*.jsdelivr.net",
    // A path that ends in "/" allows everything below it.
    "https://cdnjs.cloudflare.com/ajax/libs/",
    // One exact URL that is itself a bypass in the CSP Evaluator lists.
    "https://cdnjs.cloudflare.com/ajax/libs/angular.js/1.2.16/angular.min.js",
    "https://translate.googleapis.com/translate_a/l",
  ]) {
    test(`${host} in script-src lowers the rating`, async ({ page }) => {
      await addScriptSource(page, host);
      const csp = builder(page);
      await expect(csp.rating).toHaveText("C Basic");
      await expect(csp.alerts).toHaveCount(1);
      await expect(csp.alerts).toContainText(host);
    });
  }

  for (const host of [
    "https://static.example.com",
    "https://*.example.com",
    // Browsers load this file and nothing else from the CDN.
    "https://cdnjs.cloudflare.com/ajax/libs/htmx/2.0.4/htmx.min.js",
    "https://cdn.jsdelivr.net/npm/htmx.org@2.0.4/dist/htmx.min.js",
    "https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js",
  ]) {
    test(`${host} in script-src keeps the rating`, async ({ page }) => {
      await addScriptSource(page, host);
      const csp = builder(page);
      await expect(csp.rating).toHaveText("A+ Strict");
      await expect(csp.alerts).toHaveCount(0);
    });
  }

  test("data: is described as inline code, not as an origin", async ({
    page,
  }) => {
    await addScriptSource(page, "data:");
    const csp = builder(page);
    await expect(csp.alerts).toContainText("can carry its own code");
    await expect(csp.alerts).not.toContainText("origin");
    // Next to a source that does allow every origin, each has its own alert.
    await csp.source.fill("https:");
    await csp.source.press("Enter");
    await expect(csp.alerts).toHaveCount(2);
    await expect(csp.alerts.first()).toContainText(
      "script-src allows https:, so an injected script tag can load code from any origin",
    );
  });

  test("a long source does not widen the page on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await addScriptSource(
      page,
      "https://cdnjs.cloudflare.com/ajax/libs/angular.js/1.2.16/angular.min.js",
    );
    const csp = builder(page);
    await expect(csp.alerts).toHaveCount(1);
    await expect
      .poll(() => csp.copy.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(390);
  });

  test("the CDNs preset is rated on what it adds", async ({ page }) => {
    const csp = builder(page);
    await csp.preset("cdns").click();
    await expect(csp.rating).toHaveText("C Basic");
    await expect(csp.alerts).toContainText("https://unpkg.com");
    // Undoing the preset undoes the penalty.
    await csp.preset("cdns").click();
    await expect(csp.rating).toHaveText("A+ Strict");
    await expect(csp.alerts).toHaveCount(0);
  });

  test("'unsafe-eval' counts, with or without 'strict-dynamic'", async ({
    page,
  }) => {
    await addScriptSource(page, "'unsafe-eval'");
    const csp = builder(page);
    await expect(csp.rating).toHaveText("B Good");
    await expect(csp.alerts).toContainText("'unsafe-eval'");
    await csp.preset("strict").click();
    await expect(csp.output).toContainText("'strict-dynamic'");
    await expect(csp.rating).toHaveText("B Good");
    await expect(csp.alerts).toContainText("'unsafe-eval'");
  });

  test("'unsafe-inline' beside a nonce is a note, not an alert", async ({
    page,
  }) => {
    await addScriptSource(page, "'unsafe-inline'");
    const csp = builder(page);
    await expect(csp.rating).toHaveText("A+ Strict");
    await expect(csp.alerts).toHaveCount(0);
    await expect(csp.warnings).toContainText(
      "Browsers ignore 'unsafe-inline' in script-src",
    );
  });

  test("'strict-dynamic' cancels * and the CDN hosts", async ({ page }) => {
    const csp = builder(page);
    await addScriptSource(page, "*");
    await csp.preset("cdns").click();
    await expect(csp.rating).toHaveText("D Weak");
    await csp.preset("strict").click();
    await expect(csp.output).toContainText("'strict-dynamic'");
    await expect(csp.rating).toHaveText("A+ Strict");
    await expect(csp.alerts).toHaveCount(0);
    await expect(csp.warnings).toContainText(
      "With 'strict-dynamic', browsers ignore",
    );
  });

  test("a policy that never restricts scripts is rated weak", async ({
    page,
  }) => {
    const csp = builder(page);
    await csp.item("script-src").click();
    // default-src 'none' still covers scripts.
    await expect(csp.alerts).toHaveCount(0);
    await csp.item("default-src").click();
    await expect(csp.output).not.toContainText("script-src");
    await expect(csp.rating).toHaveText("D Weak");
    await expect(csp.warnings).toContainText(
      "Neither script-src nor default-src is set",
    );
  });

  test("the Vercel output is the JSON file, with its name outside", async ({
    page,
  }) => {
    const csp = builder(page);
    await csp.format.selectOption("vercel");
    await expect(csp.file).toHaveText("File: vercel.json");
    await expect(csp.output).toContainText('"source"');
    const config = JSON.parse(
      (await csp.output.textContent()) ?? "",
    ) as unknown;
    expect(config).toEqual({
      headers: [
        {
          source: "/(.*)",
          headers: [
            {
              key: "Content-Security-Policy",
              value: expect.stringMatching(/^default-src 'none'; script-src /),
            },
          ],
        },
      ],
    });
    // Formats that are pasted into a file of any name show no caption.
    await csp.format.selectOption("nginx");
    await expect(csp.file).toBeHidden();
  });

  for (const format of [
    "nginx",
    "apache",
    "header",
    "cloudflare",
    "netlify",
    "vercel",
    "meta",
  ]) {
    test(`the ${format} output explains the nonce placeholder`, async ({
      page,
    }) => {
      const csp = builder(page);
      await csp.format.selectOption(format);
      await expect(csp.output).toContainText(NONCE_PLACEHOLDER);
      await expect(csp.warnings).toContainText(
        `Replace ${NONCE_PLACEHOLDER} with a new random value in every response`,
      );
    });
  }

  test("the nonce note goes away with the nonce", async ({ page }) => {
    const csp = builder(page);
    await csp.item("script-src").click();
    await expect(csp.output).not.toContainText(NONCE_PLACEHOLDER);
    await expect(csp.warnings).toBeHidden();
  });

  test("the Spanish page has the same warnings", async ({ page }) => {
    await page.goto("/es/tools/csp-builder/");
    await addScriptSource(page, "*");
    const csp = builder(page);
    await expect(csp.rating).toHaveText("D Débil");
    await expect(csp.alerts).toContainText("cualquier origen");
    await expect(csp.warnings).toContainText(
      `Sustituye ${NONCE_PLACEHOLDER} por un valor aleatorio nuevo`,
    );
  });
});
