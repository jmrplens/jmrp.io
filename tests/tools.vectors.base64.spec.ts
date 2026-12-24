/**
 * Known-answer vectors for the Base64 and encoding tool.
 *
 * The wrapped inputs are the default output of `base64` (coreutils, 76
 * columns) and `openssl base64` (64 columns), and the base64url one comes from
 * Python's `base64` module. The tool counted the line breaks when it
 * padded them and answered "Could not decode input". The HTML vectors follow
 * Python's `html.unescape` and the code points Python's `ord` gives.
 */

import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const SENTENCE =
  "The quick brown fox jumps over the lazy dog, and then the lazy dog, now wide awake, chases the fox all the way home.";

// cspell:disable
/* eslint-disable no-secrets/no-secrets -- the sentence above in Base64 */
const COREUTILS_WRAPPED = `VGhlIHF1aWNrIGJyb3duIGZveCBqdW1wcyBvdmVyIHRoZSBsYXp5IGRvZywgYW5kIHRoZW4gdGhl
IGxhenkgZG9nLCBub3cgd2lkZSBhd2FrZSwgY2hhc2VzIHRoZSBmb3ggYWxsIHRoZSB3YXkgaG9t
ZS4=
`;

const OPENSSL_WRAPPED = `VGhlIHF1aWNrIGJyb3duIGZveCBqdW1wcyBvdmVyIHRoZSBsYXp5IGRvZywgYW5k
IHRoZW4gdGhlIGxhenkgZG9nLCBub3cgd2lkZSBhd2FrZSwgY2hhc2VzIHRoZSBm
b3ggYWxsIHRoZSB3YXkgaG9tZS4=
`;
/* eslint-enable no-secrets/no-secrets */
// cspell:enable

/**
 * Open the tool page.
 * @param page - Playwright page
 * @param path - Path of the tool page, in either locale
 * @returns The tool's root element
 */
async function openTool(
  page: Page,
  path = "/tools/base64-encoder/",
): Promise<Locator> {
  await blockCloudflare(page);
  await page.goto(path);
  const tool = page.locator("[data-enc-id]");
  await expect(tool).toBeVisible();
  return tool;
}

/**
 * Convert a text through the tool.
 * @param tool - The tool's root element
 * @param from - Input format id
 * @param to - Output format id
 * @param input - Text to convert
 * @returns The element that holds the output
 */
async function convert(
  tool: Locator,
  from: string,
  to: string,
  input: string,
): Promise<Locator> {
  await tool.locator('[id$="-input-format"]').selectOption(from);
  await tool.locator('[id$="-output-format"]').selectOption(to);
  await tool.locator("textarea").fill(input);
  return tool.locator('[id$="-output"]');
}

test.describe("Base64 tool vectors: line-wrapped input", () => {
  const vectors = [
    {
      name: "coreutils base64, 76 columns",
      from: "base64",
      input: COREUTILS_WRAPPED,
      expected: SENTENCE,
    },
    {
      name: "openssl base64, 64 columns",
      from: "base64",
      input: OPENSSL_WRAPPED,
      expected: SENTENCE,
    },
    {
      name: "Windows line endings",
      from: "base64",
      input: OPENSSL_WRAPPED.replaceAll("\n", "\r\n"),
      expected: SENTENCE,
    },
    {
      name: "data URI wrapped at 64 columns",
      from: "base64",
      input: `data:text/plain;base64,${OPENSSL_WRAPPED}`,
      expected: SENTENCE,
    },
    {
      name: "base64url without padding, 64 columns",
      from: "base64url",
      input:
        "wr9RdcOpIHRhbD8-Pj4_Pz9-fn4gwr9RdcOpIHRhbD8-Pj4_Pz9-fn4gwr9RdcOp\nIHRhbD8-Pj4_Pz9-fn4gwr9RdcOpIHRhbD8-Pj4_Pz9-fg",
      expected:
        "¿Qué tal?>>>???~~~ ¿Qué tal?>>>???~~~ ¿Qué tal?>>>???~~~ ¿Qué tal?>>>???~~",
    },
  ];

  for (const { name, from, input, expected } of vectors) {
    test(name, async ({ page }) => {
      const tool = await openTool(page);
      const output = await convert(tool, from, "text", input);
      await expect(output).toHaveText(expected);
      await expect(tool.locator('[id$="-error"]')).toBeHidden();
    });
  }

  test("a wrapped file downloads with its type", async ({ page }) => {
    const tool = await openTool(page);
    // First bytes of a PNG file, wrapped at 8 columns by `base64 -w 8`
    await tool.locator('[id$="-input-format"]').selectOption("base64");
    await tool
      .locator("textarea")
      // cspell:disable-next-line
      .fill("iVBORw0K\nGgoAAAAN\nSUhEUgAA\nAAEAAAAB\nCAYAAAAf\nFcSJ");
    const download = page.waitForEvent("download");
    await tool.locator(".enc-download-btn").click();
    expect((await download).suggestedFilename()).toBe("decoded-file.png");
  });
});

test.describe("Base64 tool vectors: HTML entities", () => {
  test("characters outside the BMP give one reference each", async ({
    page,
  }) => {
    const tool = await openTool(page);
    const output = await convert(tool, "text", "html", "ñ 😀 👍");
    await expect(output).toHaveText("&#241; &#128512; &#128077;");
  });

  test("references decode once", async ({ page }) => {
    const tool = await openTool(page);
    const output = await convert(
      tool,
      "html",
      "text",
      "&amp;lt;p&amp;gt; &#38;amp; &#x1F600; &lt;b&gt; &quot;&apos;",
    );
    await expect(output).toHaveText("&lt;p&gt; &amp; 😀 <b> \"'");
  });
});

test.describe("Base64 tool vectors: file size comparison", () => {
  // Five bytes become eight characters: 8 / 5 - 1 = 60 %
  const vectors = [
    {
      path: "/tools/base64-encoder/",
      expected: "5 B → 8 B (+3 B, 60.0% larger)",
    },
    {
      path: "/es/tools/base64-encoder/",
      expected: "5 B → 8 B (+3 B, 60.0% más grande)",
    },
  ];

  for (const { path, expected } of vectors) {
    test(`is written in the page language on ${path}`, async ({ page }) => {
      const tool = await openTool(page, path);
      await tool.locator('[data-mode="file"]').click();
      await tool.locator('input[type="file"]').setInputFiles({
        name: "hello.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello"),
      });
      await expect(tool.locator('[id$="-ratio"]')).toHaveText(expected);
    });
  }
});
