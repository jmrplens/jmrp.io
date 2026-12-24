/**
 * Known-answer vectors for the color contrast checker.
 *
 * Expected values were computed outside the tool:
 * - APCA: the constants and formula of apca-w3 0.1.9 (`APCAcontrast` and
 *   `sRGBtoY`), rerun in Python. The tool used the piecewise sRGB curve and
 *   printed 60.0 for #888 on #fff instead of 63.1.
 * - Color vision deficiency: the severity 1.0 matrices published by Machado,
 *   Oliveira and Fernandes (2009), applied to linear RGB in Python. The tool
 *   applied them to encoded values, so red on white read 12.08:1 for
 *   achromatopsia although its luminance ratio is 4.00:1.
 */

import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const PAGE = "/tools/color-contrast-checker/";

/**
 * Open the tool with a pair of colors in the URL, as a share link does.
 * @param page - Playwright page
 * @param fg - Foreground color, six hex digits
 * @param bg - Background color, six hex digits
 * @returns The tool's root element
 */
async function openPair(page: Page, fg: string, bg: string): Promise<Locator> {
  await blockCloudflare(page);
  await page.goto(`${PAGE}?fg=${fg}&bg=${bg}`);
  const tool = page.locator("[data-cc-id]");
  await expect(tool.locator('[id$="-fg-hex"]')).toHaveValue(`#${fg}`);
  await expect(tool.locator('[id$="-bg-hex"]')).toHaveValue(`#${bg}`);
  return tool;
}

test.describe("Contrast checker vectors: APCA", () => {
  const vectors = [
    { fg: "888888", bg: "ffffff", lc: "Lc 63.1" },
    { fg: "ffffff", bg: "888888", lc: "Lc -68.5" },
    { fg: "777777", bg: "ffffff", lc: "Lc 71.1" },
    { fg: "000000", bg: "aaaaaa", lc: "Lc 58.1" },
    { fg: "aaaaaa", bg: "000000", lc: "Lc -56.2" },
    { fg: "112233", bg: "ddeeff", lc: "Lc 91.7" },
    { fg: "ddeeff", bg: "112233", lc: "Lc -93.1" },
  ];

  for (const { fg, bg, lc } of vectors) {
    test(`#${fg} on #${bg} scores ${lc}`, async ({ page }) => {
      const tool = await openPair(page, fg, bg);
      await expect(tool.locator('[id$="-apca"]')).toHaveText(lc);
    });
  }
});

test.describe("Contrast checker vectors: color vision deficiency", () => {
  const vectors = [
    {
      fg: "ff0000",
      bg: "ffffff",
      wcag: "4.00:1",
      protanopia: "6.39:1",
      deuteranopia: "3.21:1",
      tritanopia: "3.99:1",
      achromatopsia: "4.00:1",
    },
    {
      fg: "0000ff",
      bg: "ffff00",
      wcag: "8.00:1",
      protanopia: "4.70:1",
      deuteranopia: "6.20:1",
      tritanopia: "5.22:1",
      achromatopsia: "8.02:1",
    },
  ];

  for (const { fg, bg, wcag, ...ratios } of vectors) {
    test(`#${fg} on #${bg}`, async ({ page }) => {
      const tool = await openPair(page, fg, bg);
      await expect(tool.locator('[id$="-ratio"]')).toHaveText(wcag);
      for (const [type, ratio] of Object.entries(ratios)) {
        await expect(tool.locator(`[id$="-sim-ratio-${type}"]`)).toHaveText(
          ratio,
        );
      }
    });
  }

  test("red turns into the gray of its luminance for achromatopsia", async ({
    page,
  }) => {
    const tool = await openPair(page, "ff0000", "ffffff");
    await expect(
      tool.locator('[data-type="achromatopsia"] [data-sim-role="fg"]'),
    ).toHaveCSS("background-color", "rgb(127, 127, 127)");
  });
});

test.describe("Contrast checker vectors: suggested fixes", () => {
  test("a color that cannot pass is not suggested", async ({ page }) => {
    // White is already the lightest text, at 2.85:1: only #999 can move
    const tool = await openPair(page, "ffffff", "999999");
    const cards = tool.locator(".cc-suggestion-card");
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute("data-apply", "bg");
  });

  test("both colors are suggested when both can pass", async ({ page }) => {
    // White on #666 is 5.74:1 and #888 on black 5.92:1, so each can move
    const tool = await openPair(page, "888888", "666666");
    await expect(tool.locator(".cc-suggestion-card")).toHaveCount(2);
  });

  test("applying a suggestion reaches AA", async ({ page }) => {
    const tool = await openPair(page, "ffffff", "999999");
    await tool.locator(".cc-suggestion-card").click();
    await expect(tool.locator('[id$="-aa-normal"]')).toHaveClass(/cc-pass/);
    await expect(tool.locator('[id$="-suggestions"]')).toBeHidden();
  });
});
