/**
 * Known-answer vectors for the offline PIN brute-force calculator.
 *
 * Every expected value was computed outside the tool (python3) from the inputs
 * the page states: rate = raw SHA-256 / (2 x iterations), time = alphabet^length
 * / rate, a year of 31,557,600 s. The iteration counts are the ones posts 012,
 * 017 and 018 publish: 175,000 on the ESP32-S3 and 40,000 on the classic ESP32.
 */
// cspell:locale es,en

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/pin-brute-force-calculator/";
const ES = "/es/tools/pin-brute-force-calculator/";

/** Raw SHA-256 rate of the 100x RTX 5090 cluster preset, in H/s. */
const CLUSTER = String(28_353e6 * 100);

/** Raw SHA-256 rate of the 8x RTX 5090 rig preset, in H/s. */
const RIG = String(28_353e6 * 8);

/** Raw SHA-256 rate of the RTX 3060 preset, in H/s. */
const RTX_3060 = String(3900e6);

/** The three output cells the vectors read. */
function outputs(page: Page) {
  return {
    keyspace: page.locator("[data-bfc-keyspace]"),
    rate: page.locator("[data-bfc-rate]"),
    time: page.locator("[data-bfc-time]"),
    expected: page.locator("[data-bfc-expected]"),
  };
}

test.describe("PIN brute-force calculator vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
  });

  // 28.353e9 / 350,000 = 81,008.57 guesses/s; 10,000 / 81,008.57 = 123.4 ms.
  for (const { url, label, rate } of [
    {
      url: EN,
      label: "175,000 (ESP32-S3 production)",
      rate: "81,009 guesses/s",
    },
    {
      url: ES,
      label: "175.000 (producción en ESP32-S3)",
      rate: "81.009 intentos/s",
    },
  ]) {
    test(`defaults to the ESP32-S3 production count on ${url}`, async ({
      page,
    }) => {
      await page.goto(url);
      const out = outputs(page);
      await expect(page.locator("[data-bfc-iters]")).toHaveValue("175000");
      await expect(page.locator("[data-bfc-iters] option").first()).toHaveText(
        label,
      );
      await expect(out.rate).toHaveText(rate);
      await expect(out.time).toHaveText("123 ms");
    });
  }

  // 28.353e9 / 80,000 = 354,412.5 guesses/s; 10,000 / 354,412.5 = 28.2 ms.
  test("offers the classic ESP32 production count", async ({ page }) => {
    await page.goto(EN);
    await page
      .locator("[data-bfc-iters]")
      .selectOption({ label: "40,000 (classic ESP32 production)" });
    const out = outputs(page);
    await expect(out.rate).toHaveText("354,413 guesses/s");
    await expect(out.time).toHaveText("28 ms");
  });

  // The retired preset stays reachable as a custom count:
  // 28.353e9 / 70,000 = 405,042.86 guesses/s; 10,000 / that = 24.7 ms.
  test("still computes the retired 35,000 count as a custom value", async ({
    page,
  }) => {
    await page.goto(EN);
    await page.locator("[data-bfc-iters]").selectOption("custom");
    await page.locator("[data-bfc-custom-iters]").fill("35000");
    const out = outputs(page);
    await expect(out.rate).toHaveText("405,043 guesses/s");
    await expect(out.time).toHaveText("25 ms");
  });

  // All at 600,000 iterations on the cluster: 2,362,750 guesses/s.
  // 62^12 = 4.327e7 years; 62^13 = 2.683e9 years (half: 1.341e9);
  // 62^14 = 1.663e11 years = 12.05 ages of the universe (1.38e10 years).
  for (const { url, length, time, expected } of [
    {
      url: EN,
      length: "12",
      time: "43,269,167 years",
      expected: "expected (½): 21,634,584 years",
    },
    {
      url: EN,
      length: "13",
      time: "2.7 billion years",
      expected: "expected (½): 1.3 billion years",
    },
    {
      url: ES,
      length: "13",
      time: "2700 millones de años",
      expected: "esperado (½): 1300 millones de años",
    },
    {
      url: EN,
      length: "14",
      time: "12 × the age of the universe",
      expected: "expected (½): 6 × the age of the universe",
    },
  ]) {
    test(`names the time of 62^${length} on ${url}`, async ({ page }) => {
      await page.goto(url);
      await page.locator("[data-bfc-charset]").selectOption("62");
      await page.locator("[data-bfc-iters]").selectOption("600000");
      await page.locator("[data-bfc-hw]").selectOption(CLUSTER);
      await page.locator("[data-bfc-length]").fill(length);
      const out = outputs(page);
      await expect(out.time).toHaveText(time);
      await expect(out.expected).toHaveText(expected);
    });
  }

  // 95^12 = 7.247e9 years on the cluster: over half a universe, so the old
  // code rounded it up to a whole one (and its half, 3.624e9, down to zero).
  test("does not round part of a universe age up to one", async ({ page }) => {
    await page.goto(EN);
    await page.locator("[data-bfc-charset]").selectOption("95");
    await page.locator("[data-bfc-iters]").selectOption("600000");
    await page.locator("[data-bfc-hw]").selectOption(CLUSTER);
    await page.locator("[data-bfc-length]").fill("12");
    const out = outputs(page);
    await expect(out.time).toHaveText("7.2 billion years");
    await expect(out.expected).toHaveText("expected (½): 3.6 billion years");
  });

  // Values that round to 1.0e9 years. Spanish counts them in millions, because
  // "1 mil millones" is not a Spanish number.
  // 36^14 at 600,000 on 8x RTX 5090 = 1.029e9 years (half: 514,746,366);
  // 62^12 at 40,000 on an RTX 3060 = 2.097e9 years (half: 1.049e9).
  for (const { url, size, length, iterations, sha, time, expected } of [
    {
      url: EN,
      size: "36",
      length: "14",
      iterations: "600000",
      sha: RIG,
      time: "1 billion years",
      expected: "expected (½): 514,746,366 years",
    },
    {
      url: ES,
      size: "36",
      length: "14",
      iterations: "600000",
      sha: RIG,
      time: "1000 millones de años",
      expected: "esperado (½): 514.746.366 años",
    },
    {
      url: ES,
      size: "62",
      length: "12",
      iterations: "40000",
      sha: RTX_3060,
      time: "2100 millones de años",
      expected: "esperado (½): 1000 millones de años",
    },
  ]) {
    test(`names a time that rounds to 1e9 years for ${size}^${length} on ${url}`, async ({
      page,
    }) => {
      await page.goto(url);
      await page.locator("[data-bfc-charset]").selectOption(size);
      await page.locator("[data-bfc-iters]").selectOption(iterations);
      await page.locator("[data-bfc-hw]").selectOption(sha);
      await page.locator("[data-bfc-length]").fill(length);
      const out = outputs(page);
      await expect(out.time).toHaveText(time);
      await expect(out.expected).toHaveText(expected);
    });
  }

  for (const { url, s3, classic } of [
    {
      url: EN,
      s3: "175000 (ESP32-S3 production)",
      classic: "40000 (classic ESP32 production)",
    },
    {
      url: ES,
      s3: "175000 (producción en ESP32-S3)",
      classic: "40000 (producción en ESP32 clásico)",
    },
  ]) {
    test(`the markdown twin of ${url} lists the same presets`, async ({
      request,
    }) => {
      const response = await request.get(`${url}index.md`);
      expect(response.status()).toBe(200);
      const body = await response.text();
      expect(body).toContain(s3);
      expect(body).toContain(classic);
      expect(body).not.toContain("35000");
    });
  }
});
