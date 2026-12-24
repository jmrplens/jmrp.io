/**
 * Known-answer vectors for the timestamp converter.
 *
 * Local times, timestamps and days of the year were computed with Python's
 * zoneinfo, not with the tool. The zones sit east and west of UTC, and the
 * dates fall on both sides of their DST changes.
 */
// cspell:ignore zoneinfo miércoles
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

/**
 * Opens the converter.
 *
 * @param page - Playwright page
 * @param query - Query string of the share link, or an empty string
 * @param path - Tool path, for the Spanish page
 * @returns the tool's root element
 */
async function openConverter(
  page: Page,
  query: string,
  path = "/tools/timestamp-converter/",
): Promise<Locator> {
  await blockCloudflare(page);
  await page.goto(path + query);
  return page.locator("[data-ts-id]");
}

const VECTORS = [
  {
    timezoneId: "Europe/Madrid",
    cases: [
      // Summer time, half an hour past midnight: still 30 June in UTC
      { ts: 1_782_858_600, date: "2026-07-01", time: "00:30:00", day: 182 },
      // The day the clocks go forward, before the change, and the day after
      { ts: 1_774_740_600, date: "2026-03-29", time: "00:30:00", day: 88 },
      { ts: 1_774_823_400, date: "2026-03-30", time: "00:30:00", day: 89 },
      // The day after the clocks go back
      { ts: 1_792_971_000, date: "2026-10-26", time: "00:30:00", day: 299 },
    ],
  },
  {
    timezoneId: "America/New_York",
    cases: [
      // Evening: already the next day in UTC
      { ts: 1_782_959_400, date: "2026-07-01", time: "22:30:00", day: 182 },
      { ts: 1_798_774_200, date: "2026-12-31", time: "22:30:00", day: 365 },
      // The day after the clocks go forward
      { ts: 1_773_030_600, date: "2026-03-09", time: "00:30:00", day: 68 },
    ],
  },
];

for (const { timezoneId, cases } of VECTORS) {
  test.describe(`Timestamp converter in ${timezoneId}`, () => {
    test.use({ timezoneId });

    for (const { ts, date, time, day } of cases) {
      test(`${ts} is ${date} ${time}, day ${day}`, async ({ page }) => {
        const tool = await openConverter(page, `?ts=${ts}`);
        await expect(tool.locator('input[type="date"]')).toHaveValue(date);
        await expect(tool.locator('[id$="-doy"]')).toHaveText(`${day} / 365`);

        // Editing only the time keeps the day: 15 minutes later is 900 s more
        const [hour, minute] = time.split(":").map(Number);
        const later = `${String(hour).padStart(2, "0")}:${minute + 15}:00`;
        await tool.locator('input[type="time"]').fill(later);
        await expect(tool.locator('[id$="-unix-s"]')).toHaveText(
          String(ts + 900),
        );
      });
    }
  });
}

test.describe("Timestamp converter: share links", () => {
  test.use({ timezoneId: "Europe/Madrid" });

  test("a millisecond link opens at the same instant", async ({ page }) => {
    const tool = await openConverter(page, "");
    await tool.locator('[data-unit="ms"]').click();
    await tool.locator('input[inputmode="numeric"]').fill("1798086061000");

    await expect(page).toHaveURL(/\?ts=1798086061000&unit=ms$/);
    await page.goto(page.url());
    await expect(tool.locator('[id$="-utc"]')).toHaveText(
      "2026-12-24T04:21:01.000Z",
    );
  });

  test("a second link keeps its format", async ({ page }) => {
    const tool = await openConverter(page, "?ts=1798086061&unit=s");
    await expect(page).toHaveURL(/\?ts=1798086061&unit=s$/);
    await expect(tool.locator('[id$="-utc"]')).toHaveText(
      "2026-12-24T04:21:01.000Z",
    );
  });

  test("an auto-detected link keeps the milliseconds", async ({ page }) => {
    const tool = await openConverter(page, "?ts=1798086061123");
    await expect(page).toHaveURL(/\?ts=1798086061123$/);
    await expect(tool.locator('[id$="-utc"]')).toHaveText(
      "2026-12-24T04:21:01.123Z",
    );
  });

  test("a picked date past 10-digit seconds survives the link", async ({
    page,
  }) => {
    const tool = await openConverter(page, "?ts=1798086061");
    await tool.locator('input[type="date"]').fill("2300-01-01");
    await tool.locator('input[type="time"]').fill("01:00:00");

    // 2300-01-01T00:00:00Z, which is 01:00 in Madrid
    await expect(tool.locator('[id$="-unix-s"]')).toHaveText("10413792000");
    await page.goto(page.url());
    await expect(tool.locator('[id$="-utc"]')).toHaveText(
      "2300-01-01T00:00:00.000Z",
    );
  });

  test("the Now button writes milliseconds in that unit", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-24T12:00:30Z"));
    const tool = await openConverter(page, "?ts=0&unit=ms");
    await tool.locator(".ts-now-btn").click();

    await expect(tool.locator('[id$="-utc"]')).toHaveText(
      "2026-12-24T12:00:30.000Z",
    );
    await expect(tool.locator('input[inputmode="numeric"]')).toHaveValue(
      "1798113630000",
    );
  });
});

test.describe("Timestamp converter: day names", () => {
  test.use({ timezoneId: "Europe/Madrid" });

  const pages = [
    { path: "/tools/timestamp-converter/", name: "Wednesday" },
    { path: "/es/tools/timestamp-converter/", name: "miércoles" },
  ];

  for (const { path, name } of pages) {
    test(`${path} says ${name}`, async ({ page }) => {
      const tool = await openConverter(page, "?ts=1782858600", path);
      await expect(tool.locator('[id$="-dow"]')).toHaveText(name);
    });
  }
});
