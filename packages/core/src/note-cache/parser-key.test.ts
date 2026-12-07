import { describe, expect, test } from "vite-plus/test";
import { dirname, join, relative } from "node:path";
import { parserKey, parserSharedFiles } from "./parser-key.ts";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folders = ["../note/", "../properties/", "../expiry/", "../scope/"];
const importPattern = /from "(?<target>\.\.?\/[^"]+)"/g;

/** The files outside the parser folders that a file in them imports, relative to this folder. */
function outsideImports(): string[] {
  const found = new Set<string>();
  for (const folder of folders) {
    const path = join(here, folder);
    for (const name of readdirSync(path)) {
      if (!name.endsWith(".ts") || name.endsWith(".test.ts")) continue;
      for (const match of readFileSync(join(path, name), "utf8").matchAll(importPattern)) {
        const target = relative(here, join(path, match.groups?.target ?? ""));
        const isInside = folders.some((inner) => target.startsWith(inner));
        if (!isInside) found.add(target);
      }
    }
  }
  return [...found].sort();
}

describe("parserKey", () => {
  test("gives the same 16 hex digits on each call", () => {
    const first = parserKey();
    expect({ first, second: parserKey() }).toEqual({
      first: { ok: true, value: expect.stringMatching(/^[0-9a-f]{16}$/) },
      second: first,
    });
  });

  test("covers every file outside the parser folders that the parser imports", () => {
    expect(outsideImports()).toEqual([...parserSharedFiles].sort());
  });
});
