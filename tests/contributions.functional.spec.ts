/**
 * Layout of /projects/contributions/ that the per-page suites do not see:
 * what a slow web font and an in-page link do to it (GEO audit #15).
 */
import { expect, type Page, test } from "@playwright/test";

const PATHS = ["/projects/contributions/", "/es/projects/contributions/"];

/** Height of the summary's five figures once the fonts are settled. */
async function summaryHeight(page: Page, path: string): Promise<number> {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  return page
    .locator(".sum__list")
    .evaluate((el) => Math.round(el.getBoundingClientRect().height));
}

test.describe("Contributions page layout", () => {
  for (const path of PATHS) {
    // A label or a note that took one line in the web font and two in its
    // fallback moved the whole page on the swap: CLS 0.104 at 412 px in
    // Spanish. The figures must take the same lines in both.
    for (const width of [360, 390, 412]) {
      test(`the summary takes the same height without the web fonts: ${path} at ${width} px`, async ({
        page,
        context,
      }) => {
        await page.setViewportSize({ width, height: 823 });
        const withFonts = await summaryHeight(page, path);

        const fallback = await context.newPage();
        await fallback.setViewportSize({ width, height: 823 });
        await fallback.route(/\.woff2/u, (route) => route.abort());
        expect(await summaryHeight(fallback, path)).toBe(withFonts);
      });
    }

    test(`the summary's achievements link lands clear of the header: ${path}`, async ({
      page,
    }) => {
      // No smooth scrolling, so the heading is where it ends up at once.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await page.locator(".sum__ack a").click();
      const heading = page.locator("#achievements-heading");
      await expect(heading).toBeInViewport();
      const header = await page
        .getByRole("banner")
        .evaluate((el) => el.getBoundingClientRect().bottom);
      await expect
        .poll(() => heading.evaluate((el) => el.getBoundingClientRect().top))
        .toBeGreaterThanOrEqual(header);
    });
  }
});
