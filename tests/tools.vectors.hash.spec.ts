/**
 * Known-answer vectors for the CSP hash calculator.
 *
 * The digests were computed outside the tool, with Python, and the first one
 * also with openssl:
 * `printf "document.title = 'ran';" | openssl dgst -sha256 -binary | openssl base64 -A`.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const TITLE_SCRIPT = "document.title = 'ran';";

/* eslint-disable no-secrets/no-secrets -- public digests of the scripts above */
const VECTORS = [
  {
    name: "a one-line script",
    content: TITLE_SCRIPT,
    sha256: "sha256-D1eON8T1ykTMdOy71ehPGHbmD+zJQ2YsOoilofiunII=",
    sha384:
      "sha384-347M4wwaT5+vKum4kqU3S6gBc6B3/8CGWH6VBBjXKpBK5mtq/7f4wgbSI/KwfYDk",
    sha512:
      "sha512-4dGeJ9W7sU0GtI1MLd2iWtqXYrg8u6YwgJEcPgMgwqJM7cRyCT00bCJPRi+4kYNffXiR2aBiucNX2c9wR2D2pA==",
  },
  {
    name: "a script with surrounding whitespace, which is part of the hash",
    content: "  alert(1);\n",
    sha256: "sha256-f81TxNhQnFNvJFX+I35WBU3Am3jvXtrDtpGfQSl2iDc=",
    sha384:
      "sha384-ACqozLQxWbZRyoJASCbxpcSxUXqLTwey0uTncZIVrg4kMv1CDK6w+dKyTGRwoio2",
    sha512:
      "sha512-Rn63WeL6Lxb2jb3xWzvqBYJSFB2h0becDLh1GuX2jYlsbF7j7etG+BctWKJsu+80EANuSN3ViEx23OpykZnpaA==",
  },
  {
    name: "non-ASCII text, hashed as UTF-8",
    content: "const a = 'ñ€';",
    sha256: "sha256-UDU9ufveyNnOfvDcz26XSw7re4ZQtVtMipnvdWrzOUs=",
    sha384:
      "sha384-95sAJGE75zyj/JC0+rjrliU763eP2Z0p76LsWBw73XKeote6qPEsMMfwPL/3Z0Qn",
    sha512:
      "sha512-4WnIxA6typIL2dkbdldtIzjkYSbR9MaQQIQ8pDu8FHj1p14jwHPozzNMTjgu0Ba/TentM7EtroeLJaog0l7Utw==",
  },
];
/* eslint-enable no-secrets/no-secrets */

/** One output cell of the calculator (`sha256`, `directive`, `html`...). */
function output(page: Page, name: string) {
  return page.locator(`[data-hash-output="${name}"]`);
}

test.describe("CSP hash calculator vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/tools/hash-calculator/");
  });

  for (const vector of VECTORS) {
    test(`hashes ${vector.name}`, async ({ page }) => {
      await page.locator('[data-hash-role="input"]').fill(vector.content);

      await expect(output(page, "sha256")).toHaveText(vector.sha256);
      await expect(output(page, "sha384")).toHaveText(vector.sha384);
      await expect(output(page, "sha512")).toHaveText(vector.sha512);
      await expect(output(page, "directive")).toHaveText(
        `script-src '${vector.sha256}';`,
      );
      // The markup carries the hashed bytes and nothing else: textContent, not
      // toHaveText, because the latter collapses whitespace.
      await expect
        .poll(() => output(page, "html").textContent())
        .toBe(`<script>${vector.content}</script>`);
    });
  }

  test("the printed HTML runs under the printed directive", async ({
    page,
  }) => {
    await page.locator('[data-hash-role="input"]').fill(TITLE_SCRIPT);
    await expect(output(page, "sha256")).toHaveText(VECTORS[0].sha256);
    const directive = await output(page, "directive").textContent();
    const html = await output(page, "html").textContent();

    await page.route("**/csp-hash-proof", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { "Content-Security-Policy": directive ?? "" },
        body: `<!doctype html><title>blocked</title>${html}`,
      }),
    );
    await page.goto("/csp-hash-proof");
    await expect(page).toHaveTitle("ran");
  });
});
