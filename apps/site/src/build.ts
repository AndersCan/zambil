/** Writes apps/site/dist/index.html: the page template filled with the recorded demo. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Demo } from "./demo.ts";
import demoJson from "./demo.json" with { type: "json" };
import { renderPage } from "./render-page.ts";

function main(): void {
  const site = join(import.meta.dirname, "..");
  const demo: Demo = demoJson;
  const page = renderPage(readFileSync(join(site, "index.html"), "utf8"), demo);
  const unfilled = page.match(/<!--demo:[\w-]+-->/g) ?? [];
  if (unfilled.length > 0) {
    process.exitCode = 1;
    const markers = unfilled.join(", ");
    console.error(`build: no demo value for ${markers}`);
    return;
  }
  mkdirSync(join(site, "dist"), { recursive: true });
  writeFileSync(join(site, "dist/index.html"), page);
}

main();
