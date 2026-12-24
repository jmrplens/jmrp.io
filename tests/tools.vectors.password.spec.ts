/**
 * Known-answer vectors for the passphrase mode of the password generator.
 *
 * The list has 945 words, so a word adds log2(945) = 9.884 bits; the number is
 * drawn from 1,000 values, 9.966 bits. The tool floors both parts, which gives
 * floor(8 x 9.884) + 9 = 88 for its default (computed with python3).
 */
// cspell:locale es,en

import fs from "node:fs";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/password-generator/";
const ES = "/es/tools/password-generator/";

/** Open the tool and switch it to passphrase mode. */
async function openPassphrase(page: Page, url: string) {
  await blockCloudflare(page);
  await page.goto(url);
  await page.locator('[data-mode="passphrase"]').click();
}

test.describe("Password generator passphrase vectors", () => {
  for (const { url, bits, strength } of [
    { url: EN, bits: "88 bits of entropy", strength: "Strong" },
    { url: ES, bits: "88 bits de entropía", strength: "Fuerte" },
  ]) {
    test(`the default passphrase passes 80 bits on ${url}`, async ({
      page,
    }) => {
      await openPassphrase(page, url);
      // Eight capitalized words and a number below 1,000, joined by hyphens.
      await expect(page.locator(".pwd-result")).toHaveText(
        /^(?:[A-Z][a-z]+-){8}\d{1,3}$/,
      );
      await expect(page.locator('[id$="-words-value"]')).toHaveText("8");
      await expect(page.locator(".pwd-entropy")).toHaveText(bits);
      await expect(page.locator(".pwd-strength-label")).toHaveText(strength);
    });
  }

  for (const { words, bits, strength } of [
    { words: "5", bits: "58 bits of entropy", strength: "Fair" },
    { words: "7", bits: "78 bits of entropy", strength: "Good" },
  ]) {
    test(`${words} words stay below 80 bits`, async ({ page }) => {
      await openPassphrase(page, EN);
      await page.locator('[id$="-words"]').fill(words);
      await expect(page.locator(".pwd-entropy")).toHaveText(bits);
      await expect(page.locator(".pwd-strength-label")).toHaveText(strength);
    });
  }

  test("the FAQ states the size of the list the tool ships", async ({
    page,
  }) => {
    const source = fs.readFileSync(
      "src/components/apps/PasswordGenerator.astro",
      "utf8",
    );
    const start = source.indexOf("const wordList = [");
    const list = source.slice(start, source.indexOf("];", start));
    const words = list.match(/"[A-Za-z]+"/g) ?? [];
    expect(new Set(words.map((word) => word.toLowerCase())).size).toBe(945);
    expect(words).toHaveLength(945);

    await page.goto(EN);
    await expect(page.locator("main")).toContainText(
      "about 9.9 bits with this tool's 945-word list",
    );
    await page.goto(ES);
    await expect(page.locator("main")).toContainText(
      "unos 9,9 bits con la lista de 945 palabras de esta herramienta",
    );
  });
});
