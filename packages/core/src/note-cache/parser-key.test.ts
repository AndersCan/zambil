import { describe, expect, test } from "vite-plus/test";
import { dirname, join, relative } from "node:path";
import { nodeNoteFilesIo } from "./note-files-io.ts";
import { parserKey, parserSharedFiles } from "./parser-key.ts";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folders = ["../note/", "../properties/", "../expiry/", "../scope/"];
const importPattern = /from "(?<target>\.\.?\/[^"]+)"/g;

/** The relative imports of a source file, as paths relative to this folder. */
function importsOf(file: string): string[] {
  const source = readFileSync(join(here, file), "utf8");
  return [...source.matchAll(importPattern)].map((match) =>
    relative(here, join(here, dirname(file), match.groups?.target ?? "")),
  );
}

/** Every file outside the parser folders that the parser reaches through its imports. */
function outsideImports(): string[] {
  const queue: string[] = [];
  for (const folder of folders) {
    for (const name of readdirSync(join(here, folder))) {
      if (name.endsWith(".ts") && !name.endsWith(".test.ts")) queue.push(`${folder}${name}`);
    }
  }
  const seen = new Set<string>(queue);
  const found = new Set<string>();
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    for (const target of importsOf(file)) {
      if (seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
      if (!folders.some((folder) => target.startsWith(folder))) found.add(target);
    }
  }
  return [...found].sort();
}

describe("parserKey", () => {
  test("gives the same 16 hex digits on each call", () => {
    const first = parserKey(nodeNoteFilesIo);
    expect({ first, second: parserKey(nodeNoteFilesIo) }).toEqual({
      first: { ok: true, value: expect.stringMatching(/^[0-9a-f]{16}$/) },
      second: first,
    });
  });

  test("covers every file outside the parser folders that the parser reaches", () => {
    expect(outsideImports()).toEqual([...parserSharedFiles].sort());
  });
});
