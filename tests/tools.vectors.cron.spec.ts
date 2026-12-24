/**
 * Known-answer vectors for the cron builder.
 *
 * The dates were computed with Python's calendar, not with the tool. The rule
 * for the two day fields is the one in the source of Debian's cron
 * (3.0pl1-197) and of cronie: a field whose first character is "*" must match
 * together with the other one, and otherwise either match is enough.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const NOW = new Date("2026-12-24T12:00:30Z");

/**
 * Opens the builder with the clock fixed at NOW.
 *
 * @param page - Playwright page
 * @param expr - Cron expression to load through the share link
 * @returns the tool's root element
 */
async function openBuilder(page: Page, expr: string): Promise<Locator> {
  await blockCloudflare(page);
  await page.clock.setFixedTime(NOW);
  await page.goto(`/tools/cron-builder/?expr=${expr.replaceAll(" ", "+")}`);
  return page.locator("[data-cron-id]");
}

test.describe("Cron builder: field buttons", () => {
  const picks: { field: string; values: number[]; expected: string }[] = [
    // Evenly spaced from the field minimum, but a step would add values
    { field: "dom", values: [1, 15], expected: "0 0 1,15 * *" },
    { field: "minute", values: [0, 5], expected: "0,5 0 * * *" },
    { field: "minute", values: [0, 7], expected: "0,7 0 * * *" },
    { field: "hour", values: [0, 6], expected: "0 0,6 * * *" },
    { field: "month", values: [1, 4, 7], expected: "0 0 * 1,4,7 *" },
    { field: "dow", values: [0, 3], expected: "0 0 * * 0,3" },
    { field: "dow", values: [0, 2, 4], expected: "0 0 * * 0,2,4" },
    // Every value of the step: the step is exact and stays
    { field: "minute", values: [0, 30], expected: "*/30 0 * * *" },
    { field: "minute", values: [0, 15, 30, 45], expected: "*/15 0 * * *" },
    { field: "hour", values: [0, 6, 12, 18], expected: "0 */6 * * *" },
    { field: "month", values: [1, 7], expected: "0 0 * */6 *" },
    // Except in the day fields, where a leading * changes the schedule
    { field: "dom", values: [1, 17], expected: "0 0 1,17 * *" },
    { field: "dow", values: [0, 2, 4, 6], expected: "0 0 * * 0,2,4,6" },
  ];

  for (const { field, values, expected } of picks) {
    test(`${field} ${values.join(",")} gives ${expected}`, async ({ page }) => {
      const tool = await openBuilder(page, "0 0 * * *");
      const group = tool.locator(`.cron-field-group[data-field="${field}"]`);
      await group.locator('[data-action="clear"]').click();
      for (const value of values) {
        await group.locator(`[data-val="${value}"]`).click();
      }

      await expect(tool.locator(".cron-expr-input")).toHaveValue(expected);
      await expect(group.locator('[aria-pressed="true"]')).toHaveCount(
        values.length,
      );
    });
  }

  test("a click rewrites its own field and keeps the text of the others", async ({
    page,
  }) => {
    const tool = await openBuilder(page, "0 0 */2 * 7");
    const minutes = tool.locator('.cron-field-group[data-field="minute"]');
    await minutes.locator('[data-val="20"]').click();
    await expect(tool.locator(".cron-expr-input")).toHaveValue(
      "0,20 0 */2 * 7",
    );
  });
});

test.describe("Cron builder: buttons of both day fields", () => {
  test.use({ timezoneId: "Europe/Madrid", locale: "en-GB" });

  // Neither field starts with *, so every one of these runs on either match
  const dayPairs: {
    dom: number[];
    dow: number[];
    expected: string;
    firstRuns: RegExp[];
  }[] = [
    {
      dom: [1, 17],
      dow: [1],
      expected: "0 0 1,17 * 1",
      firstRuns: [/28 Dec 2026/, /1 Jan 2027/, /4 Jan 2027/, /11 Jan 2027/],
    },
    {
      dom: [1, 15],
      dow: [0, 6],
      expected: "0 0 1,15 * 0,6",
      firstRuns: [/26 Dec 2026/, /27 Dec 2026/, /1 Jan 2027/, /2 Jan 2027/],
    },
  ];

  for (const { dom, dow, expected, firstRuns } of dayPairs) {
    test(`dom ${dom.join(",")} and dow ${dow.join(",")} give ${expected}`, async ({
      page,
    }) => {
      const tool = await openBuilder(page, "0 0 * * *");
      for (const [field, values] of Object.entries({ dom, dow })) {
        const group = tool.locator(`.cron-field-group[data-field="${field}"]`);
        await group.locator('[data-action="clear"]').click();
        for (const value of values) {
          await group.locator(`[data-val="${value}"]`).click();
        }
      }

      await expect(tool.locator(".cron-expr-input")).toHaveValue(expected);
      const dates = tool.locator(".cron-next-date");
      for (const [index, date] of firstRuns.entries()) {
        await expect(dates.nth(index)).toHaveText(date);
      }
    });
  }
});

const ZONES = ["Europe/Madrid", "America/New_York"];

const SCHEDULES: { name: string; expr: string; runs: string[] }[] = [
  {
    name: "yearly",
    expr: "0 0 1 1 *",
    runs: [
      "Fri, 1 Jan 2027, 00:00",
      "Sat, 1 Jan 2028, 00:00",
      "Mon, 1 Jan 2029, 00:00",
      "Tue, 1 Jan 2030, 00:00",
      "Wed, 1 Jan 2031, 00:00",
      "Thu, 1 Jan 2032, 00:00",
      "Sat, 1 Jan 2033, 00:00",
      "Sun, 1 Jan 2034, 00:00",
      "Mon, 1 Jan 2035, 00:00",
      "Tue, 1 Jan 2036, 00:00",
    ],
  },
  {
    // Crosses every DST change of two years and keeps the wall-clock hour
    name: "quarterly at 9:00",
    expr: "0 9 1 1,4,7,10 *",
    runs: [
      "Fri, 1 Jan 2027, 09:00",
      "Thu, 1 Apr 2027, 09:00",
      "Thu, 1 Jul 2027, 09:00",
      "Fri, 1 Oct 2027, 09:00",
      "Sat, 1 Jan 2028, 09:00",
      "Sat, 1 Apr 2028, 09:00",
      "Sat, 1 Jul 2028, 09:00",
      "Sun, 1 Oct 2028, 09:00",
      "Mon, 1 Jan 2029, 09:00",
      "Sun, 1 Apr 2029, 09:00",
    ],
  },
  {
    name: "29 February",
    expr: "0 0 29 2 *",
    runs: [
      "Tue, 29 Feb 2028, 00:00",
      "Sun, 29 Feb 2032, 00:00",
      "Fri, 29 Feb 2036, 00:00",
      "Wed, 29 Feb 2040, 00:00",
      "Mon, 29 Feb 2044, 00:00",
      "Sat, 29 Feb 2048, 00:00",
      "Thu, 29 Feb 2052, 00:00",
      "Tue, 29 Feb 2056, 00:00",
      "Sun, 29 Feb 2060, 00:00",
      "Fri, 29 Feb 2064, 00:00",
    ],
  },
  {
    name: "a day field starting with * must match with the other one",
    expr: "0 0 */2 * 1",
    runs: [
      "Mon, 11 Jan 2027, 00:00",
      "Mon, 25 Jan 2027, 00:00",
      "Mon, 1 Feb 2027, 00:00",
      "Mon, 15 Feb 2027, 00:00",
      "Mon, 1 Mar 2027, 00:00",
      "Mon, 15 Mar 2027, 00:00",
      "Mon, 29 Mar 2027, 00:00",
      "Mon, 5 Apr 2027, 00:00",
      "Mon, 19 Apr 2027, 00:00",
      "Mon, 3 May 2027, 00:00",
    ],
  },
  {
    // Counterpart of the previous vector: neither field starts with *
    name: "two restricted day fields run on either",
    expr: "0 0 1,15 * 1",
    runs: [
      "Mon, 28 Dec 2026, 00:00",
      "Fri, 1 Jan 2027, 00:00",
      "Mon, 4 Jan 2027, 00:00",
      "Mon, 11 Jan 2027, 00:00",
      "Fri, 15 Jan 2027, 00:00",
      "Mon, 18 Jan 2027, 00:00",
      "Mon, 25 Jan 2027, 00:00",
      "Mon, 1 Feb 2027, 00:00",
      "Mon, 8 Feb 2027, 00:00",
      "Mon, 15 Feb 2027, 00:00",
    ],
  },
];

for (const timezoneId of ZONES) {
  test.describe(`Cron builder: next runs in ${timezoneId}`, () => {
    test.use({ timezoneId, locale: "en-GB" });

    for (const { name, expr, runs } of SCHEDULES) {
      test(`${expr}: ${name}`, async ({ page }) => {
        const tool = await openBuilder(page, expr);
        await expect(tool.locator(".cron-next-date")).toHaveText(runs);
      });
    }
  });
}

test("Cron builder: a date that does not exist never runs", async ({
  page,
}) => {
  const tool = await openBuilder(page, "0 0 30 2 *");
  await expect(tool.locator(".cron-next-list")).toHaveText(/never runs/);
});

// 02:30 on the Sunday the clocks go forward: a real date every year, but a
// local time that does not exist (checked with Python's time zone data).
const SKIPPED: { timezoneId: string; expr: string }[] = [
  { timezoneId: "Europe/Madrid", expr: "30 2 25-31 3 */7" },
  { timezoneId: "America/New_York", expr: "30 2 8-14 3 */7" },
];

for (const { timezoneId, expr } of SKIPPED) {
  test.describe(`Cron builder: only skipped times in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test(`${expr} is not reported as an impossible date`, async ({ page }) => {
      const tool = await openBuilder(page, expr);
      await expect(tool.locator(".cron-next-list")).toHaveText(
        /a clock change skips this time/,
      );
    });
  });
}
