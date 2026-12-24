/**
 * Known-answer vectors for the Nginx config generator.
 *
 * The expected directives come from running the generated files in a private
 * nginx 1.31.11: with them /.env drips for minutes and /a.css carries the
 * headers of the server block and reaches the backend with the client's Host.
 * With the previous output /.env was closed at once with 0 bytes, /a.css had no
 * security header, and the backend saw "Host: backend_app".
 */
// cspell:ignore respuesta bytes por segundo xmlrpc phpmyadmin myadmin

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/nginx-config-generator/";
const ES = "/es/tools/nginx-config-generator/";

/** Applies a preset, ticks extra options and returns the generated file. */
async function generate(page: Page, preset: string, extra: string[] = []) {
  await page.goto(EN);
  const tool = page.locator("[data-ngx-id]");
  const button = tool.locator(`[data-preset="${preset}"]`);
  await button.click();
  await expect(button).toHaveClass(/ngx-preset-active/);
  const id = await tool.getAttribute("data-ngx-id");
  for (const option of extra) {
    await page.locator(`#${id}-${option}`).check();
  }
  return (await page.locator(`#${id}-output`).textContent()) ?? "";
}

/** The directives of the first location whose opening line has `opening`. */
function location(config: string, opening: string) {
  const [, rest = ""] = config.split(`location ${opening}`, 2);
  const [body = ""] = rest.split("\n    }", 1);
  return body
    .split("\n")
    .slice(1)
    .map((line) => line.replace(/\s+#.*$/, "").trim())
    .filter(Boolean);
}

test.describe("Nginx config generator vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
  });

  test("the tarpit answers slowly instead of dropping the connection", async ({
    page,
  }) => {
    const config = await generate(page, "hardened");

    for (const opening of [String.raw`~ /\.(?!well-known)`, "~* ^/(wp-admin"]) {
      expect(location(config, opening)).toEqual([
        "error_page 418 = @tarpit;",
        "return 418;",
      ]);
    }

    const tarpit = location(config, "@tarpit");
    expect(tarpit).toEqual(
      expect.arrayContaining([
        "limit_rate 10;",
        "gzip off;",
        "brotli off;",
        "types { }",
        "default_type application/octet-stream;",
      ]),
    );
    expect(config).not.toContain("return 444;");
    expect(config).not.toContain("zone=tarpit");

    // $request_id is 32 hexadecimal digits: the body has to be 4096 bytes.
    const quoted = (start: string) =>
      /"([^"]*)"/.exec(tarpit.find((d) => d.startsWith(start)) ?? "")?.[1] ??
      "";
    const fill = quoted("set $tarpit_fill").replaceAll(
      "$request_id",
      "0".repeat(32),
    );
    expect(quoted("return 200").replaceAll("$tarpit_fill", () => fill)).toBe(
      "0".repeat(4096),
    );
  });

  test("the tarpit names brotli only when brotli is on", async ({ page }) => {
    // "brotli off" without the module is an unknown directive to nginx -t.
    const config = await generate(page, "php", ["tarpit"]);
    expect(location(config, "@tarpit")).toContain("gzip off;");
    expect(config).not.toContain("brotli");
  });

  test("blocked paths match whole segments", async ({ page }) => {
    const config = await generate(page, "php");
    const source = /location ~\* (\^\/\(wp-admin\S+) \{/.exec(config)?.[1];
    const pattern = new RegExp(source ?? "missing", "i");

    const paths = [
      "/wp-admin",
      "/wp-admin/install.php",
      "/wp-login.php",
      "/xmlrpc.php",
      "/phpMyAdmin/index.php",
      "/admin",
      "/administrator/",
      "/administration",
      "/admin-guide/",
      "/mysql-tuning-guide",
      "/wp-login-help",
      "/blog/admin",
    ];
    expect(paths.filter((path) => pattern.test(path))).toEqual([
      "/wp-admin",
      "/wp-admin/install.php",
      "/wp-login.php",
      "/xmlrpc.php",
      "/phpMyAdmin/index.php",
      "/admin",
      "/administrator/",
    ]);
  });

  for (const preset of ["static", "reverse-proxy", "spa", "php", "hardened"]) {
    test(`static assets keep the server headers (${preset})`, async ({
      page,
    }) => {
      const config = await generate(page, preset);
      expect(config).toContain("add_header X-Content-Type-Options");
      const assets = location(config, String.raw`~* \.(js|css`);
      expect(assets).toContain("expires 30d;");
      // One add_header in a location cancels all the inherited ones.
      expect(assets.filter((d) => d.startsWith("add_header"))).toEqual([]);
    });
  }

  test("proxied assets send the same request headers as the pages", async ({
    page,
  }) => {
    const config = await generate(page, "reverse-proxy", ["ssl-early"]);
    const proxyLines = (opening: string) =>
      location(config, opening).filter((d) => d.startsWith("proxy_"));

    const expected = [
      "proxy_pass http://backend_app;",
      "proxy_set_header Host $host;",
      "proxy_set_header X-Real-IP $remote_addr;",
      "proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
      "proxy_set_header X-Forwarded-Proto $scheme;",
      "proxy_http_version 1.1;",
      'proxy_set_header Connection "";',
      "proxy_set_header Early-Data $ssl_early_data;",
    ];
    expect(proxyLines("/ {")).toEqual(expected);
    expect(proxyLines(String.raw`~* \.(js|css`)).toEqual(expected);
  });

  test("the hint says what the tarpit does in both languages", async ({
    page,
  }) => {
    for (const { url, text } of [
      { url: EN, text: "a 4 KB answer at 10 bytes per second" },
      { url: ES, text: "una respuesta de 4 KB a 10 bytes por segundo" },
    ]) {
      await page.goto(url);
      const tool = page.locator("[data-ngx-id]");
      await tool.locator('[data-preset="hardened"]').click();
      await expect(tool.getByText(text)).toBeVisible();
    }
  });
});
