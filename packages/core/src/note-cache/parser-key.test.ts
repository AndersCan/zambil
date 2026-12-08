import { describe, expect, test } from "vite-plus/test";
import { dirname, join, relative } from "node:path";
import { parserKey, parserSharedFiles } from "./parser-key.ts";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { left } from "../either.ts";
import { nodeNoteFilesIo } from "./note-files-io.ts";
const here = dirname(fileURLToPath(import.meta.url));
const folders = ["../note/", "../properties/", "../expiry/", "../scope/"];
// Quoted import targets; a template literal with `${` is left out, since its target is not known.
const importPattern =
  /\b(?:from|import)\s*\(?\s*(?:"(?<double>\.\.?\/[^"]+)"|'(?<single>\.\.?\/[^']+)'|`(?<template>\.\.?\/(?:[^`$]|\$(?!\{))+)`)/g;

/** The folder listing and file reading the scan uses; tests pass their own. */
type ScanIo = { list: (folder: string) => string[]; read: (file: string) => string };

const fsScanIo: ScanIo = {
  list: (folder) => readdirSync(join(here, folder)),
  read: (file) => readFileSync(join(here, file), "utf8"),
};

/** The relative imports of a source file, as paths relative to this folder. */
function importsOf(file: string, io: ScanIo): string[] {
  const source = io.read(file);
  return [...source.matchAll(importPattern)].map((match) =>
    relative(
      here,
      join(
        here,
        dirname(file),
        match.groups?.double ?? match.groups?.single ?? match.groups?.template ?? "",
      ),
    ),
  );
}

/** Every file outside the parser folders that the parser reaches through its imports. */
function outsideImports(io: ScanIo = fsScanIo): string[] {
  const queue: string[] = [];
  for (const folder of folders) {
    for (const name of io.list(folder)) {
      if (name.endsWith(".ts") && !name.endsWith(".test.ts")) queue.push(`${folder}${name}`);
    }
  }
  const seen = new Set<string>(queue);
  const found = new Set<string>();
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    for (const target of importsOf(file, io)) {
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

  test("lists the parser folders through the io it is given", () => {
    const listed: string[] = [];
    const io = {
      ...nodeNoteFilesIo,
      listFolder: (path: string) => {
        listed.push(relative(here, path));
        return left("no listing");
      },
    };
    expect({ key: parserKey(io), listed }).toEqual({
      key: { ok: false, error: "no listing" },
      listed: ["../note"],
    });
  });

  test("follows side-effect imports as well as named ones", () => {
    const files: Record<string, string> = {
      "../note/parse-note.ts": 'import "../repo/read-folder.ts";\n',
    };
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) => files[file] ?? "",
    };
    expect(outsideImports(io)).toEqual(["../repo/read-folder.ts"]);
  });

  test("follows single-quoted side-effect imports", () => {
    const files: Record<string, string> = {
      "../note/parse-note.ts": "import '../repo/read-folder.ts';\n",
    };
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) => files[file] ?? "",
    };
    expect(outsideImports(io)).toEqual(["../repo/read-folder.ts"]);
  });

  test.each([
    ['import "../repo/$cache.ts";\n'],
    ["import '../repo/$cache.ts';\n"],
    ["const load = () => import(`../repo/$cache.ts`);\n"],
  ])("follows an import whose path has a $ (%s)", (source) => {
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) => (file === "../note/parse-note.ts" ? source : ""),
    };
    expect(outsideImports(io)).toEqual(["../repo/$cache.ts"]);
  });

  test("leaves out a template-literal import with an interpolation", () => {
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) =>
        file === "../note/parse-note.ts" ? "const load = (n) => import(`../repo/${n}.ts`);\n" : "",
    };
    expect(outsideImports(io)).toEqual([]);
  });

  test("follows template-literal dynamic imports without interpolation", () => {
    const files: Record<string, string> = {
      "../note/parse-note.ts": "const load = () => import(`../repo/read-folder.ts`);\n",
    };
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) => files[file] ?? "",
    };
    expect(outsideImports(io)).toEqual(["../repo/read-folder.ts"]);
  });

  test("follows dynamic imports", () => {
    const files: Record<string, string> = {
      "../note/parse-note.ts": 'const load = () => import("../repo/read-folder.ts");\n',
    };
    const io: ScanIo = {
      list: (folder) => (folder === "../note/" ? ["parse-note.ts"] : []),
      read: (file) => files[file] ?? "",
    };
    expect(outsideImports(io)).toEqual(["../repo/read-folder.ts"]);
  });

  test("covers every file outside the parser folders that the parser reaches", () => {
    expect(outsideImports()).toEqual([...parserSharedFiles].sort());
  });
});
