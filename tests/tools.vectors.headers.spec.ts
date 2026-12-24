/**
 * Known-answer vectors for the HTTP security headers analyzer.
 *
 * The expectations come from the specifications, not from the tool: HSTS
 * directive names are case-insensitive (RFC 6797, section 6.1) and so is the
 * nosniff value (Fetch standard, X-Content-Type-Options ABNF), so a letter
 * case variant must get the same result as the canonical spelling.
 *
 * Nothing here reaches the network: the header proxy is always mocked.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

/** The result card of one analyzed header. */
function card(page: Page, header: string) {
  return page.locator(".hdr-result-card").filter({
    has: page.locator(".hdr-result-name", { hasText: header }),
  });
}

/** Pastes a raw header block and runs the analysis. */
async function analyze(page: Page, headers: string) {
  await page.locator("[data-hdr-id] textarea").fill(headers);
  await page.locator(".hdr-analyze-btn").click();
}

test.describe("HTTP headers analyzer vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
    await page.route("**/api/headers-proxy", (route) =>
      route.fulfill({
        json: {
          headers: [
            { name: "x-content-type-options", value: "NOSNIFF" },
            {
              name: "strict-transport-security",
              value: "MAX-AGE=63072000; INCLUDESUBDOMAINS; PRELOAD",
            },
          ],
        },
      }),
    );
    await page.goto("/tools/http-headers-analyzer/");
  });

  for (const value of ["nosniff", "NoSniff", "NOSNIFF"]) {
    test(`X-Content-Type-Options: ${value} is correct`, async ({ page }) => {
      await analyze(page, `X-Content-Type-Options: ${value}`);
      const result = card(page, "x-content-type-options");
      await expect(result.locator(".hdr-result-value")).toHaveText(value);
      await expect(result.locator(".hdr-result-score")).toHaveText("10/10");
      await expect(result).toContainText("Correctly set to nosniff");
    });
  }

  test("a value that is not nosniff is still rejected", async ({ page }) => {
    await analyze(page, "X-Content-Type-Options: no-sniff");
    const result = card(page, "x-content-type-options");
    await expect(result.locator(".hdr-result-score")).toHaveText("2/10");
    await expect(result).toContainText("Should be exactly 'nosniff'");
  });

  for (const value of [
    "max-age=63072000; includeSubDomains; preload",
    "max-age=63072000; includesubdomains; preload",
    "Max-Age=63072000; IncludeSubdomains; Preload",
  ]) {
    test(`Strict-Transport-Security: ${value} is complete`, async ({
      page,
    }) => {
      await analyze(page, `Strict-Transport-Security: ${value}`);
      const result = card(page, "strict-transport-security");
      await expect(result.locator(".hdr-result-score")).toHaveText("15/15");
      await expect(result).not.toContainText("Missing");
      // The header is shown as received, whatever its letter case.
      await expect(result.locator(".hdr-result-value")).toHaveText(value);
    });
  }

  test("a max-age of 0 switches HSTS off in any letter case", async ({
    page,
  }) => {
    await analyze(page, "Strict-Transport-Security: Max-Age=0");
    await expect(
      card(page, "strict-transport-security").locator(".hdr-result-score"),
    ).toHaveText("1/15");
  });

  test("fetched headers are read the same way", async ({ page }) => {
    await page.locator('[data-hdr-id] input[id$="-url"]').fill("example.com");
    await page.locator(".hdr-fetch-btn").click();
    await expect(
      card(page, "x-content-type-options").locator(".hdr-result-score"),
    ).toHaveText("10/10");
    await expect(
      card(page, "strict-transport-security").locator(".hdr-result-score"),
    ).toHaveText("15/15");
  });
});
