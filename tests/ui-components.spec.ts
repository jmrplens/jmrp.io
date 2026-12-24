/**
 * UI Component Interaction Tests
 *
 * Tests interactive UI components:
 * - CopyButton: click-to-copy, success state
 * - Collapsible: toggle open/closed, aria-expanded
 * - TableOfContentsDrawer: open/close, heading navigation
 * - Mermaid: SVG rendered, aria-label present, label contrast, phone scroll
 * - Tabs: arrow navigation, panel visibility
 * - TerminalSession: command/output display, copy
 * - ThemeToggle: persistence, CSS variable update
 * - Mobile menu: open/close, Escape key
 * - CV FAB: open drawer, section navigation
 * - References: one entry per cited page
 * - DeltaCompare: badge text and shared decimal places
 */

/* eslint-disable playwright/no-conditional-in-test -- Component checks require conditionals */
/* eslint-disable playwright/no-wait-for-timeout -- UI animations need delays */
/* eslint-disable playwright/no-conditional-expect -- Component presence checks need conditionals */
/* eslint-disable playwright/no-force-option -- Overlapping elements require force clicks */

import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

// ─── CopyButton ──────────────────────────────────────────────────────

test.describe("CopyButton", () => {
  test("shows success state after click", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await blockCloudflare(page);
    // Blog posts have copy buttons on code blocks
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const copyBtn = page.locator(".copy-button").first();
    await expect(copyBtn).toBeVisible();

    // Click copy
    await copyBtn.click();
    await page.waitForTimeout(300);

    // Success icon should appear
    const successIcon = copyBtn.locator(".success-icon");
    await expect(successIcon).toBeVisible();
  });

  test("copies content to clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await blockCloudflare(page);
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const copyBtn = page.locator(".copy-button").first();
    await copyBtn.click();
    await page.waitForTimeout(300);

    // Verify clipboard has content
    const clipboardContent = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(clipboardContent.length).toBeGreaterThan(0);
  });
});

// ─── Collapsible ─────────────────────────────────────────────────────

test.describe("Collapsible", () => {
  test("toggles open and closed", async ({ page }) => {
    await blockCloudflare(page);
    // Blog posts use Collapsible components
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const details = page.locator("details.collapsible-wrapper").first();
    // Skip if no collapsible on page
    if ((await details.count()) === 0) return;

    // Initially may be closed
    const summary = details.locator("summary");
    await expect(summary).toBeVisible();

    // Open it
    await summary.click();
    await expect(details).toHaveAttribute("open", "");

    // Close it
    await summary.click();
    await expect(details).not.toHaveAttribute("open", "");
  });
});

// ─── Mermaid Diagrams ────────────────────────────────────────────────

test.describe("Mermaid Diagrams", () => {
  test("renders SVG with aria-label", async ({ page }) => {
    await blockCloudflare(page);
    // Find a post that has Mermaid diagrams
    await page.goto("/blog/003-implementing-content-security-policy-nginx/");

    const mermaidFigures = page.locator(".mermaid-figure");
    const count = await mermaidFigures.count();

    if (count === 0) {
      // Try another post
      await page.goto("/blog/001-secure-nginx-client-certificates/");
    }

    const figures = page.locator(".mermaid-figure");
    const figCount = await figures.count();
    expect(figCount, "No Mermaid figures found on test pages").toBeGreaterThan(
      0,
    );

    for (let i = 0; i < figCount; i++) {
      const figure = figures.nth(i);
      // SVG should be rendered
      const svg = figure.locator("svg");
      await expect(svg).toBeVisible();

      // Container should have aria-label or aria-labelledby
      const ariaLabel = await figure.getAttribute("aria-label");
      const ariaLabelledBy = await figure.getAttribute("aria-labelledby");
      expect(
        ariaLabel ?? ariaLabelledBy,
        `Mermaid figure ${i} missing aria-label or aria-labelledby`,
      ).toBeTruthy();
    }
  });

  // Mermaid sizes its boxes at build time, so a font or a rule missing from
  // Mermaid.astro fills connectors with black or lets labels outgrow them.
  for (const path of [
    "/blog/003-implementing-content-security-policy-nginx/",
    "/es/blog/003-implementing-content-security-policy-nginx/",
    "/blog/007-mikrotik-wireguard-dual-stack-vpn/",
    "/es/blog/007-mikrotik-wireguard-dual-stack-vpn/",
  ]) {
    test(`draws labels and connectors whole on ${path}`, async ({ page }) => {
      await blockCloudflare(page);
      await page.goto(path);
      const drawings = page.locator('svg[id^="mermaid-"]');
      expect(await drawings.count()).toBeGreaterThan(0);

      const problems = await drawings.evaluateAll((svgs) =>
        svgs.flatMap((svg) => {
          const found: string[] = [];
          for (const link of svg.querySelectorAll(
            ":scope .flowchart-link path:not(.marker)",
          )) {
            if (getComputedStyle(link).fill !== "none") {
              found.push(`${svg.id}: filled connector`);
            }
          }
          for (const box of svg.querySelectorAll("g.node, g.edgeLabel")) {
            const label = box.querySelector("text");
            const shape = box.querySelector<SVGGraphicsElement>("rect, path");
            if (!label || !shape) continue;
            const text = label.getBBox();
            const area = shape.getBBox();
            if (
              text.width > area.width + 1.5 ||
              text.height > area.height + 1.5
            ) {
              found.push(`${svg.id}: clipped "${label.textContent.trim()}"`);
            }
          }
          for (const title of svg.querySelectorAll("text.cluster-label")) {
            const area = title.getBoundingClientRect();
            for (const link of svg.querySelectorAll<SVGPathElement>(
              ":scope .flowchart-link path:not(.marker)",
            )) {
              const matrix = link.getScreenCTM();
              if (!matrix) continue;
              for (let at = 0; at <= link.getTotalLength(); at += 2) {
                const { x, y } = link
                  .getPointAtLength(at)
                  .matrixTransform(matrix);
                if (
                  x > area.left &&
                  x < area.right &&
                  y > area.top &&
                  y < area.bottom
                ) {
                  found.push(`${svg.id}: arrow over "${title.textContent}"`);
                  break;
                }
              }
            }
          }
          return found;
        }),
      );
      expect(problems).toEqual([]);
    });
  }

  // axe leaves the contrast of SVG text undecided, so nothing else checks it.
  for (const colorScheme of ["light", "dark"] as const) {
    for (const path of [
      "/blog/003-implementing-content-security-policy-nginx/",
      "/es/blog/006-implementing-mikrotik-honeypot/",
      "/blog/007-mikrotik-wireguard-dual-stack-vpn/",
      "/es/blog/009-running-tor-bridge/",
      "/blog/016-esp32-authenticated-ota-no-downgrade/",
    ]) {
      test(`keeps box labels readable in the ${colorScheme} theme on ${path}`, async ({
        page,
      }) => {
        await blockCloudflare(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute(
          "data-theme",
          colorScheme,
        );

        const { labels, problems } = await page
          .locator('svg[id^="mermaid-"]')
          .evaluateAll((svgs) => {
            const luminance = (color: string) => {
              const [r, g, b] = (color.match(/[\d.]+/g) ?? [])
                .slice(0, 3)
                .map((channel) => {
                  const value = Number(channel) / 255;
                  return value <= 0.04045
                    ? value / 12.92
                    : ((value + 0.055) / 1.055) ** 2.4;
                });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            let labels = 0;
            const problems: string[] = [];
            for (const svg of svgs) {
              for (const shape of svg.querySelectorAll(
                ":scope g.node > :is(rect, polygon, circle, path), rect.actor, rect.note",
              )) {
                const label = shape.parentElement?.querySelector("text");
                if (!label) continue;
                labels += 1;
                const [low, high] = [label, shape]
                  .map((element) => luminance(getComputedStyle(element).fill))
                  .toSorted((a, b) => a - b);
                const ratio = (high + 0.05) / (low + 0.05);
                if (ratio >= 4.5) continue;
                problems.push(
                  `${svg.id}: "${label.textContent.trim()}" ${ratio.toFixed(2)}`,
                );
              }
            }
            return { labels, problems };
          });
        expect(labels).toBeGreaterThan(0);
        expect(problems).toEqual([]);
      });
    }
  }

  test("scrolls a wide diagram on a phone instead of shrinking its text", async ({
    page,
  }) => {
    await blockCloudflare(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/blog/009-running-tor-bridge/");

    const area = page.locator(".mermaid-content").first();
    await area.scrollIntoViewIfNeeded();
    const measure = () =>
      area.evaluate((element) => {
        const svg = element.querySelector("svg")!;
        const box = svg.getBoundingClientRect();
        return {
          textSize:
            (Number.parseFloat(getComputedStyle(svg).fontSize) * box.width) /
            svg.viewBox.baseVal.width,
          hiddenLeft: element.getBoundingClientRect().left - box.left,
          hiddenRight: box.right - element.getBoundingClientRect().right,
        };
      });

    const start = await measure();
    expect(start.textSize).toBeGreaterThanOrEqual(9.99);
    expect(start.hiddenLeft).toBeCloseTo(0, 0);
    expect(start.hiddenRight).toBeGreaterThan(100);

    // Reachable by keyboard, with a name, and able to show the far end.
    await expect(area).toHaveRole("group");
    await expect(area).toHaveAccessibleName(/^Onion routing/);
    await area.focus();
    await expect(area).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await measure()).hiddenLeft)
      .toBeGreaterThan(0);
    await area.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await expect
      .poll(async () => (await measure()).hiddenRight)
      .toBeLessThanOrEqual(1);

    // Only the diagram scrolls sideways, never the page.
    await page.evaluate(() => window.scrollBy(500, 0));
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("does not enlarge a small diagram on a phone", async ({ page }) => {
    await blockCloudflare(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    // The second diagram: 325 px wide, in a figure limited to 260 px.
    const area = page.locator(".mermaid-content").nth(1);
    await expect(area).not.toHaveAttribute("tabindex");
    const sizes = await area.evaluate((element) => ({
      drawing: element.querySelector("svg")!.getBoundingClientRect().width,
      scroll: element.scrollWidth - element.clientWidth,
    }));
    expect(sizes.drawing).toBeCloseTo(260, 0);
    expect(sizes.scroll).toBe(0);
  });
});

// ─── Tabs ────────────────────────────────────────────────────────────

test.describe("Tabs Component", () => {
  test("switches panels on label click", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const tabsContainer = page.locator(".tabs-container").first();
    if ((await tabsContainer.count()) === 0) return;

    // Get tab labels
    const labels = tabsContainer.locator(".tab-label");
    const labelCount = await labels.count();
    expect(labelCount).toBeGreaterThanOrEqual(2);

    // Click second tab
    await labels.nth(1).click();

    // Second panel should be visible
    const panels = tabsContainer.locator(".tab-panel");
    const secondPanel = panels.nth(1);
    await expect(secondPanel).toBeVisible();
  });

  test("keyboard arrow navigation works", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const tabsContainer = page.locator(".tabs-container").first();
    if ((await tabsContainer.count()) === 0) return;

    const firstLabel = tabsContainer.locator(".tab-label").first();
    await firstLabel.click();
    await firstLabel.press("ArrowRight");

    // Second panel should now be visible
    const panels = tabsContainer.locator(".tab-panel");
    if ((await panels.count()) >= 2) {
      await expect(panels.nth(1)).toBeVisible();
    }
  });
});

// ─── TerminalSession ─────────────────────────────────────────────────

test.describe("TerminalSession", () => {
  test("displays command and output sections", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const session = page.locator(".terminal-session").first();
    if ((await session.count()) === 0) return;

    // Should have terminal header
    const header = session.locator(".terminal-header");
    await expect(header).toBeVisible();

    // Should have command section
    const command = session.locator('[data-ts="command"]');
    if ((await command.count()) > 0) {
      await expect(command.first()).toBeVisible();
    }
  });

  test("has working copy button", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await blockCloudflare(page);
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const session = page.locator(".terminal-session").first();
    if ((await session.count()) === 0) return;

    const copyBtn = session.locator(".copy-button").first();
    if ((await copyBtn.count()) > 0) {
      await copyBtn.click();
      await page.waitForTimeout(300);
      const successIcon = copyBtn.locator(".success-icon");
      await expect(successIcon).toBeVisible();
    }
  });
});

// ─── ThemeToggle ─────────────────────────────────────────────────────

test.describe("ThemeToggle", () => {
  test("toggles between light and dark theme", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/");

    const toggleBtn = page.locator("#theme-toggle");
    await expect(toggleBtn).toBeVisible();

    // Get initial theme
    const initialTheme = await page.evaluate(
      () => document.documentElement.dataset.theme,
    );

    // Click toggle
    await toggleBtn.click();
    await page.waitForTimeout(200);

    // Theme should change
    const newTheme = await page.evaluate(
      () => document.documentElement.dataset.theme,
    );
    expect(newTheme).not.toBe(initialTheme);
  });

  test("persists theme across navigation", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/");

    const toggleBtn = page.locator("#theme-toggle");
    await toggleBtn.click();
    await page.waitForTimeout(200);

    const themeAfterToggle = await page.evaluate(
      () => document.documentElement.dataset.theme,
    );

    // Navigate to another page
    await page.goto("/blog/");
    await page.waitForTimeout(200);

    const themeAfterNav = await page.evaluate(
      () => document.documentElement.dataset.theme,
    );
    expect(themeAfterNav).toBe(themeAfterToggle);
  });
});

// ─── Mobile Menu ─────────────────────────────────────────────────────

test.describe("Mobile Menu", () => {
  test("opens and closes on hamburger click", async ({ page }) => {
    await blockCloudflare(page);

    // Set mobile viewport
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");

    const menuToggle = page.locator("#menu-toggle");
    await expect(menuToggle).toBeVisible();

    // Open menu
    await menuToggle.click();
    await page.waitForTimeout(300);

    const navLinks = page.locator("#nav-drawer");
    await expect(navLinks).toHaveClass(/open/);

    // Close via the drawer's ✕ (the burger sits behind the open drawer).
    // Two twins share the class (the pointer <label> and the JS <button>
    // the enhancement script swaps in), so target whichever is visible.
    await page.locator(".drawer__close:visible").click();
    await page.waitForTimeout(300);
    await expect(navLinks).not.toHaveClass(/open/);
  });

  test("closes on Escape key", async ({ page }) => {
    await blockCloudflare(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");

    const menuToggle = page.locator("#menu-toggle");
    await menuToggle.click();
    await page.waitForTimeout(300);

    // Press Escape
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    const navLinks = page.locator("#nav-drawer");
    await expect(navLinks).not.toHaveClass(/open/);
  });
});

// ─── TableOfContents Drawer ──────────────────────────────────────────

test.describe("Table of Contents Drawer", () => {
  test("opens and closes on FAB click", async ({ page }) => {
    await blockCloudflare(page);
    // The ToC FAB/drawer is the mobile affordance (≤1024px); on desktop the
    // sticky rail replaces it, so test at a narrow viewport.
    await page.setViewportSize({ width: 800, height: 1200 });
    // Blog posts have ToC
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const tocToggle = page.locator("#toc-toggle-btn");
    if ((await tocToggle.count()) === 0) return;

    await tocToggle.click();
    await page.waitForTimeout(300);

    const drawer = page.locator("#toc-drawer");
    await expect(drawer).toHaveClass(/open/);

    // Close
    const closeBtn = page.locator("#toc-close-btn");
    await closeBtn.click();
    await page.waitForTimeout(300);
    await expect(drawer).not.toHaveClass(/open/);
  });

  test("contains heading links", async ({ page }) => {
    await blockCloudflare(page);
    // ToC drawer is mobile-only (≤1024px); the desktop rail replaces it.
    await page.setViewportSize({ width: 800, height: 1200 });
    await page.goto("/blog/001-secure-nginx-client-certificates/");

    const tocToggle = page.locator("#toc-toggle-btn");
    if ((await tocToggle.count()) === 0) return;

    await tocToggle.click();
    await page.waitForTimeout(300);

    const tocLinks = page.locator(".toc-content a");
    const count = await tocLinks.count();
    expect(count).toBeGreaterThan(0);

    // Each link should have an href starting with #
    for (let i = 0; i < Math.min(count, 5); i++) {
      const href = await tocLinks.nth(i).getAttribute("href");
      expect(href).toMatch(/^#/);
    }
  });
});

// ─── CV FAB Menu ─────────────────────────────────────────────────────

test.describe("CV FAB Menu", () => {
  test("opens drawer on FAB click", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/cv");

    const fab = page.locator("#cv-menu-trigger");
    if ((await fab.count()) === 0) return;

    await fab.click();
    await page.waitForTimeout(300);

    const drawer = page.locator("#cv-drawer");
    await expect(drawer).toHaveClass(/open/);

    // Should have section links
    const sectionLinks = drawer.locator(".cv-section-link");
    const count = await sectionLinks.count();
    expect(count).toBeGreaterThan(0);
  });

  test("closes on backdrop click", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/cv");

    const fab = page.locator("#cv-menu-trigger");
    if ((await fab.count()) === 0) return;

    await fab.click();
    await page.waitForTimeout(300);

    const backdrop = page.locator("#cv-backdrop");
    await backdrop.click({ force: true });
    await page.waitForTimeout(300);

    const drawer = page.locator("#cv-drawer");
    await expect(drawer).not.toHaveClass(/open/);
  });
});

// ─── References ──────────────────────────────────────────────────────

test.describe("References", () => {
  test("lists site-relative references alongside external ones", async ({
    page,
  }) => {
    await blockCloudflare(page);
    await page.goto("/blog/006-implementing-mikrotik-honeypot/");

    const references = page.locator(".references-list .reference-link");
    await expect(references.first()).toBeVisible();

    // The post links to the tarpit post in its prose, so that internal link
    // belongs in the reference list too: it is a cited source like any other.
    const hrefs = await references.evaluateAll((links) =>
      links.map((l) => l.getAttribute("href")),
    );
    expect(hrefs).toContain("/blog/005-implementing-tarpit-nginx/");
  });

  test("keeps internal references in the same tab", async ({ page }) => {
    await blockCloudflare(page);
    await page.goto("/blog/006-implementing-mikrotik-honeypot/");

    const internal = page.locator(
      '.references-list a[href="/blog/005-implementing-tarpit-nginx/"]',
    );
    await expect(internal).toHaveCount(1);
    // Only off-site references open in a new tab.
    await expect(internal).not.toHaveAttribute("target", "_blank");
  });

  test("lists a page once however many of its sections are linked", async ({
    page,
  }) => {
    await blockCloudflare(page);
    // Post 016 links four sections of the ESP-IDF OTA guide and five lines of
    // esp_ota_ops.c; each of those pages is one source, not nine.
    await page.goto("/blog/016-esp32-authenticated-ota-no-downgrade/");

    const pages = await page
      .locator(".references-list .reference-link")
      .evaluateAll((links) =>
        links.map((l) => {
          const url = new URL(l.getAttribute("href") ?? "", location.href);
          url.hash = "";
          return url.href;
        }),
      );
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter((url, i) => pages.indexOf(url) !== i)).toEqual([]);
  });
});

// ─── DeltaCompare ────────────────────────────────────────────────────

test.describe("DeltaCompare", () => {
  test("badges carry no stray space and a row shares its decimals", async ({
    page,
  }) => {
    await blockCloudflare(page);
    // Rows 0.83 / 2.84 and 1.5 / 22.4: each row keeps its own places, so the
    // computed 22.4 does not gain a digit it was never known to.
    await page.goto("/blog/012-device-bound-key-derivation/");

    const chart = page.locator(".delta").first();
    const badges = await chart.locator(".delta__badge-abs").allTextContents();
    expect(badges.map((b) => b.trim())).toEqual(["(+2.01 s)", "(+20.9 s)"]);

    const values = await chart.locator(".delta__val").allTextContents();
    expect(values.map((v) => v.replaceAll(/\s+/g, " ").trim())).toEqual([
      "0.83 s",
      "2.84 s",
      "1.5 s",
      "22.4 s",
    ]);
  });
});
