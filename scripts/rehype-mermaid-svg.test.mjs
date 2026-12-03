import assert from "node:assert/strict";
import { test } from "node:test";

import { rehypeMermaidSvg } from "./rehype-mermaid-svg.mjs";

/**
 * Builds the `<pre class="mermaid">` element the remark plugin emits.
 *
 * @param {string} source Diagram source.
 * @returns {object} A hast element.
 */
function diagram(source) {
  return {
    type: "element",
    tagName: "pre",
    properties: { className: ["mermaid"] },
    children: [{ type: "text", value: source }],
  };
}

const file = {
  fail(message) {
    throw new Error(message);
  },
};

test("replaces each diagram with its own drawing, in order", async () => {
  const seen = [];
  const render = async (sources) => {
    seen.push(...sources);
    return sources.map((_, index) => ({
      svg: `<svg id="mermaid-${index}"></svg>`,
    }));
  };
  const paragraph = {
    type: "element",
    tagName: "p",
    properties: {},
    children: [],
  };
  const tree = {
    type: "root",
    children: [
      diagram("flowchart LR\n A --> B"),
      paragraph,
      diagram("sequenceDiagram"),
    ],
  };

  await rehypeMermaidSvg({ render })(tree, file);

  assert.deepEqual(seen, ["flowchart LR\n A --> B", "sequenceDiagram"]);
  assert.deepEqual(
    tree.children.map((node) => [node.tagName, node.properties.id]),
    [
      ["svg", "mermaid-0"],
      ["p", undefined],
      ["svg", "mermaid-1"],
    ],
  );
});

test("starts no browser on a page without diagrams", async () => {
  const render = async () => assert.fail("the renderer must not run");
  const other = {
    ...diagram("text"),
    properties: { className: ["astro-code"] },
  };
  await rehypeMermaidSvg({ render })({ type: "root", children: [other] }, file);
});

test("a diagram that cannot be drawn stops the build with Mermaid's reason", async () => {
  const render = async () => [{ error: "Parse error on line 2" }];
  const tree = { type: "root", children: [diagram("flowchart LR\n A --")] };
  await assert.rejects(
    rehypeMermaidSvg({ render })(tree, file),
    /diagram 0: Parse error on line 2/,
  );
});
