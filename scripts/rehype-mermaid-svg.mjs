import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { fromHtmlIsomorphic } from "hast-util-from-html-isomorphic";
import { chromium } from "playwright";
import { SKIP, visit } from "unist-util-visit";

/**
 * Draws Mermaid diagrams at build time and puts each one in the page as an
 * inline SVG, so no Mermaid code reaches the visitor.
 *
 * It replaces `rehype-mermaid` and `mermaid-isomorphic`, which pin Mermaid 11
 * and carry modes this site never used (PNG and data-URI output, a second dark
 * rendering, icon packs, KaTeX and Font Awesome styles). Every diagram here is
 * a `mermaid-render` fence that `remark-mermaid-bypass.mjs` turns into
 * `<pre class="mermaid">`, and that is the one form this plugin reads.
 *
 * Two details other code depends on:
 *
 *   * Diagrams are numbered per page, `mermaid-0`, `mermaid-1`, and so on.
 *     `svg-styles.ts` finds them by that id.
 *   * Mermaid measures text in the browser to size its boxes, so the font has
 *     to stay `arial,sans-serif`: the page must show the font it measured.
 */

/** Browser flags needed because the build runs as root. */
const LAUNCH_ARGS = ["--no-sandbox", "--disable-setuid-sandbox"];

const FONT_FAMILY = "arial,sans-serif";

const BLANK_PAGE =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body></body></html>';

/**
 * Runs INSIDE the browser page: renders every diagram and returns, for each,
 * either its SVG or the reason it failed. It cannot use anything from this
 * module's scope.
 *
 * @param {{ diagrams: string[], config: object }} input Sources and Mermaid configuration.
 * @returns {Promise<{ svg?: string, error?: string }[]>} One result per diagram, in order.
 */
/* c8 ignore start */
async function renderInPage({ diagrams, config }) {
  const { mermaid } = globalThis;
  const container = document.createElement("div");
  container.style.cssText = "max-height:0;opacity:0;overflow:hidden";
  document.body.append(container);
  mermaid.initialize({ ...config, startOnLoad: false });

  /**
   * Moves every subgraph title an arrow runs through to the nearest free spot
   * on its line, if there is one. Mermaid centers titles, and an arrow into a
   * subgraph usually enters at the center too.
   *
   * @param {SVGSVGElement} svg Drawing attached to the document.
   */
  function clearTitles(svg) {
    // Half an arrowhead plus air, and the gap kept to the sides of the box.
    const reach = 6;
    const inset = 8;
    const points = [];
    for (const path of svg.querySelectorAll("path.flowchart-link")) {
      const matrix = path.getCTM();
      const length = path.getTotalLength();
      for (let at = 0; at <= length; at += 2) {
        points.push(path.getPointAtLength(at).matrixTransform(matrix));
      }
    }
    const boxOf = (element) => {
      const { x, y, width, height } = element.getBBox();
      const { a, d, e, f } = element.getCTM();
      return {
        x: x * a + e,
        y: y * d + f,
        width: width * a,
        height: height * d,
      };
    };
    const titles = [...svg.querySelectorAll("g.cluster-label")].filter(
      (title) => title.textContent.trim(),
    );
    const obstacles = [
      ...svg.querySelectorAll("g.node, g.edgeLabel"),
      ...titles,
    ].map((element) => ({ element, box: boxOf(element) }));

    for (const title of titles) {
      const box = boxOf(title);
      const frame = boxOf(title.parentElement.querySelector("rect"));
      const isFree = (x) =>
        points.every(
          (point) =>
            !(
              point.x > x - reach &&
              point.x < x + box.width + reach &&
              point.y > box.y &&
              point.y < box.y + box.height
            ),
        ) &&
        obstacles.every(
          ({ element, box: other }) =>
            !(
              element !== title &&
              other.x < x + box.width &&
              other.x + other.width > x &&
              other.y < box.y + box.height &&
              other.y + other.height > box.y
            ),
        );
      if (isFree(box.x)) continue;
      const first = frame.x + inset;
      const last = frame.x + frame.width - inset - box.width;
      const spots = [];
      for (let x = first; x <= last; x += 2) spots.push(x);
      spots.sort((p, q) => Math.abs(p - box.x) - Math.abs(q - box.x));
      const free = spots.find((x) => isFree(x));
      if (free === undefined) continue;
      const { a } = title.getCTM();
      const move = svg.createSVGTransform();
      move.setTranslate((free - box.x) / a, 0);
      title.transform.baseVal.appendItem(move);
      const own = obstacles.find(({ element }) => element === title);
      own.box = { ...box, x: free };
    }
  }

  const results = [];
  for (const [index, source] of diagrams.entries()) {
    try {
      const { svg } = await mermaid.render(
        `mermaid-${index}`,
        source,
        container,
      );
      // Serialized as XML so the tags inside labels (`<br>`) come out closed.
      container.innerHTML = svg;
      const element = container.querySelector("svg");
      clearTitles(element);
      results.push({ svg: new XMLSerializer().serializeToString(element) });
      container.replaceChildren();
    } catch (error) {
      results.push({ error: String(error?.message ?? error) });
    }
  }
  return results;
}
/* c8 ignore stop */

/**
 * Creates a renderer that shares one browser between the pages being built at
 * the same time and closes it when the last of them is done, so a build never
 * leaves a browser running.
 *
 * @param {object} [mermaidConfig] Configuration handed to `mermaid.initialize`.
 * @returns {(diagrams: string[]) => Promise<{ svg?: string, error?: string }[]>} The renderer.
 */
export function createMermaidRenderer(mermaidConfig = {}) {
  const mermaidPath = createRequire(import.meta.url).resolve(
    "mermaid/dist/mermaid.js",
  );
  const config = { fontFamily: FONT_FAMILY, ...mermaidConfig };
  let script;
  let browser;
  let active = 0;

  return async (diagrams) => {
    active += 1;
    browser ??= chromium.launch({ args: LAUNCH_ARGS });
    const current = browser;
    try {
      script ??= readFile(mermaidPath, "utf8");
      const page = await (await current).newPage();
      try {
        await page.setContent(BLANK_PAGE);
        await page.addScriptTag({ content: await script });
        return await page.evaluate(renderInPage, { diagrams, config });
      } finally {
        await page.close();
      }
    } finally {
      active -= 1;
      if (active === 0) {
        browser = undefined;
        // A failed launch already rejected above; closing must not hide it.
        const instance = await current.catch(() => null);
        await instance?.close();
      }
    }
  };
}

/**
 * Tells whether a node is the `<pre class="mermaid">` the remark plugin emits.
 *
 * @param {import("hast").Element} node Element to test.
 * @returns {boolean} `true` for a diagram.
 */
function isDiagram(node) {
  if (node.tagName !== "pre") return false;
  const className = node.properties?.className;
  return Array.isArray(className) && className.includes("mermaid");
}

/**
 * Rehype plugin: replaces each `<pre class="mermaid">` with its drawing. A
 * diagram Mermaid cannot draw stops the build and names the file.
 *
 * @param {{ mermaidConfig?: object, render?: (diagrams: string[]) => Promise<{ svg?: string, error?: string }[]> }} [options]
 *   Mermaid configuration; `render` replaces the browser in tests.
 * @returns {import("unified").Transformer<import("hast").Root>} A rehype transformer.
 */
export function rehypeMermaidSvg(options = {}) {
  const render = options.render ?? createMermaidRenderer(options.mermaidConfig);

  return async (tree, file) => {
    const found = [];
    visit(tree, "element", (node, index, parent) => {
      if (!isDiagram(node)) return;
      const source = node.children
        .filter((child) => child.type === "text")
        .map((child) => child.value)
        .join("");
      found.push({ node, parent, source });
      return SKIP;
    });
    // No diagrams: do not start a browser.
    if (found.length === 0) return;

    const results = await render(found.map(({ source }) => source));
    for (const [index, { node, parent }] of found.entries()) {
      const { svg, error } = results[index];
      if (!svg) {
        file.fail(`Mermaid could not draw diagram ${index}: ${error}`, node);
      }
      const [drawing] = fromHtmlIsomorphic(svg, { fragment: true }).children;
      parent.children[parent.children.indexOf(node)] = drawing;
    }
  };
}
