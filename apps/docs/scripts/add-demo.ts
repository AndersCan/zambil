/** Builds the recorded session of apps/site and copies it into the docs build at /demo/. Run after `astro build`. */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

function main(): void {
  const apps = join(import.meta.dirname, "../..");
  execFileSync(process.execPath, [join(apps, "site/src/build.ts")], { stdio: "inherit" });
  mkdirSync(join(apps, "docs/dist/demo"), { recursive: true });
  copyFileSync(join(apps, "site/dist/index.html"), join(apps, "docs/dist/demo/index.html"));
}

main();
