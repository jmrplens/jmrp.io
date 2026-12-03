/**
 * Mermaid rendering check.
 *
 * Draws one sequence diagram with the renderer the build uses, to confirm that
 * the headless browser and the installed Mermaid work together.
 */

import { createMermaidRenderer } from "./rehype-mermaid-svg.mjs";

const render = createMermaidRenderer({ theme: "neutral" });
const [result] = await render([
  `sequenceDiagram
    participant C as Client
    participant N as Nginx
    C->>N: Client Hello
    N->>C: Request Cert
    C->>N: Client Cert`,
]);

if (result.svg) {
  console.log(`Success (SVG length: ${result.svg.length})`);
} else {
  console.error(`Failed: ${result.error}`);
  process.exitCode = 1;
}
