import { expect, test } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { readFileSync } from "node:fs";

const pnpmCommands = new Set([
  "add",
  "approve-builds",
  "dlx",
  "exec",
  "install",
  "list",
  "remove",
  "update",
  "why",
]);

function listDocumentedScripts(markdown: string): string[] {
  const scripts = new Set<string>();
  for (const match of markdown.matchAll(/`pnpm (?:run )?([a-z][\w:-]*)/g)) {
    const name = match[1];
    if (name !== undefined && !pnpmCommands.has(name)) scripts.add(name);
  }
  return [...scripts].toSorted();
}

test("every pnpm script that AGENTS.md names exists in package.json", () => {
  const agents = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  const documented = listDocumentedScripts(agents);
  const missing = documented.filter((name) => !Object.hasOwn(manifest.scripts, name));
  expect({ documented: documented.length > 0, missing }).toEqual({ documented: true, missing: [] });
});

test("the quick start gives the hand edit for a shell pnpm setup cannot infer before the global install", () => {
  const readme = readFileSync(
    new URL("../apps/docs/src/content/docs/quick-start.md", import.meta.url),
    "utf8",
  );
  const handEdit = readme.indexOf("cannot infer your shell");
  const install = readme.indexOf("`pnpm add -g zambil`");
  expect({ handEdit: handEdit >= 0, installFirst: install >= 0 && install < handEdit }).toEqual({
    handEdit: true,
    installFirst: false,
  });
});

test("the quick start leaves the pnpm PATH lines to pnpm setup", () => {
  const readme = readFileSync(
    new URL("../apps/docs/src/content/docs/quick-start.md", import.meta.url),
    "utf8",
  );
  expect(readme.split("\n").filter((line) => line.includes("PNPM_HOME"))).toEqual([]);
});

test("the quick start does not say a pnpm setup that cannot infer the shell changes no file", () => {
  const readme = readFileSync(
    new URL("../apps/docs/src/content/docs/quick-start.md", import.meta.url),
    "utf8",
  );
  expect(readme.includes("it changes no file")).toBe(false);
});

test("the update guide bundle note keeps the history of the checked-out commit", () => {
  const readme = readFileSync(
    new URL("../apps/docs/src/content/docs/guides/update-and-uninstall.md", import.meta.url),
    "utf8",
  );
  expect(readme.includes("except the checked-out one, are not in the bundle")).toBe(false);
  expect(readme.includes("in the history of the checked-out commit")).toBe(true);
});
