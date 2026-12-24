/**
 * Known-answer vectors for the regex tester's match limit.
 *
 * The tool lists 1,000 matches at most. Every text here is one letter repeated
 * a known number of times, so the true number of matches is its length. The
 * tool used to print "1000" for 1,500 matches with no sign of the cut.
 */

import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

/**
 * Open the tool and match /a/g against a run of that letter.
 * @param page - Playwright page
 * @param path - Path of the tool page, in either locale
 * @param length - Number of letters, and so of matches
 * @returns The tool's root element
 */
async function matchLetters(
  page: Page,
  path: string,
  length: number,
): Promise<Locator> {
  await blockCloudflare(page);
  await page.goto(path);
  const tool = page.locator("[data-rgx-id]");
  await tool.locator('[id$="-pattern"]').fill("a");
  await tool.locator('[id$="-flags"]').fill("g");
  await tool.locator('[id$="-test"]').fill("a".repeat(length));
  return tool;
}

test.describe("Regex tester vectors: match limit", () => {
  const limited = [
    {
      path: "/tools/regex-tester/",
      count: "1,000+",
      notice: "Only the first 1,000 matches are shown; the text has more.",
    },
    {
      path: "/es/tools/regex-tester/",
      count: "1000+",
      notice:
        // cspell:disable-next-line
        "Solo se muestran las primeras 1000 coincidencias; el texto tiene más.",
    },
  ];

  for (const { path, count, notice } of limited) {
    test(`1,001 and 1,500 matches say so on ${path}`, async ({ page }) => {
      const tool = await matchLetters(page, path, 1500);
      await expect(tool.locator('[id$="-count"]')).toHaveText(count);
      await expect(tool.getByText(notice)).toBeVisible();
      await expect(tool.locator(".rgx-detail-item")).toHaveCount(1000);

      await tool.locator('[id$="-test"]').fill("a".repeat(1001));
      await expect(tool.locator('[id$="-highlight"]')).toHaveText(
        "a".repeat(1001),
      );
      await expect(tool.locator('[id$="-count"]')).toHaveText(count);
    });
  }

  test("exactly 1,000 matches are a complete count", async ({ page }) => {
    const tool = await matchLetters(page, "/tools/regex-tester/", 1500);
    const notice = tool.locator('[id$="-limit"]');
    await expect(notice).toBeVisible();

    await tool.locator('[id$="-test"]').fill("a".repeat(1000));
    await expect(tool.locator('[id$="-count"]')).toHaveText("1000");
    await expect(notice).toBeHidden();
  });
});
