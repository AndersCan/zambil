import type { Either } from "../either.ts";
import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import { nodeNoteFilesIo } from "./note-files-io.ts";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** The one file in this folder that may touch the file system. */
const allowedFile = "note-files-io.ts";

/** Matches `from "x"`, `import "x"` (side-effect), `import("x")`, in either quote style. */
const importPattern = /(?:\bfrom|\bimport\s*\(?)\s*["'](?<target>[^"']+)["']/g;

/** Whether an import reaches the file system, by `node:fs`, `fs`, their `/promises` forms, or the shared file readers. */
function reachesFileSystem(target: string): boolean {
  return (
    /^(node:)?fs(\/promises)?$/.test(target) ||
    target.endsWith("read-text-file.ts") ||
    target.endsWith("read-folder.ts")
  );
}

/** Whether the source of a module imports the file system, by any import form the scan matches. */
function importsFileSystem(source: string): boolean {
  const targets = [...source.matchAll(importPattern)].map((match) => match.groups?.target ?? "");
  return targets.some(reachesFileSystem);
}

interface FileSystemImportsOutsideOptions {
  list: (folder: string) => string[];
  readText: (path: string) => Either<unknown, string>;
  allowed: string;
}

/**
 * The non-test source files of a folder that import the file system, other than the allowed file.
 * The folder listing and the reader are passed in, so the scan uses the same file actions as the code it checks.
 */
function fileSystemImportsOutside(
  folder: string,
  options: FileSystemImportsOutsideOptions,
): string[] {
  const offenders: string[] = [];
  for (const name of options.list(folder).toSorted()) {
    const isSource = name.endsWith(".ts") && !name.endsWith(".test.ts");
    const isAllowed = name === options.allowed;
    if (!isSource || isAllowed) continue;
    const source = options.readText(join(folder, name));
    if (!source.ok) throw source.error;
    if (importsFileSystem(source.value)) offenders.push(name);
  }
  return offenders;
}

function listFolder(folder: string): string[] {
  return readdirSync(folder);
}

describe("note cache file access", () => {
  test("only the file system handler imports the file system", () => {
    const offenders = fileSystemImportsOutside(here, {
      list: listFolder,
      readText: nodeNoteFilesIo.readText,
      allowed: allowedFile,
    });
    expect(offenders).toEqual([]);
  });

  test("the matcher sees every import form of the file system, in either quote style", () => {
    const fileSystemSources = [
      `import { readFileSync } from "node:fs";`,
      `import { readFileSync } from 'fs';`,
      `import "node:fs";`,
      `import 'fs/promises';`,
      `import * as fs from "node:fs"`,
      `const fs = await import("node:fs");`,
      `export { readTextFile } from "../repo/read-text-file.ts";`,
      `import { readFolder } from '../repo/read-folder.ts';`,
    ];
    const otherSources = [
      `import { left, right } from "../either.ts";`,
      `import type { NoteFilesIo } from './note-files-io.ts';`,
      `import "./setup.ts";`,
      `const name = "fs";`,
    ];
    expect({
      reached: fileSystemSources.map(importsFileSystem),
      other: otherSources.map(importsFileSystem),
    }).toEqual({
      reached: fileSystemSources.map(() => true),
      other: otherSources.map(() => false),
    });
  });

  test("the scan finds the file system import when nothing is allowed", () => {
    const offenders = fileSystemImportsOutside(here, {
      list: listFolder,
      readText: nodeNoteFilesIo.readText,
      allowed: "",
    });
    expect(offenders).toEqual([allowedFile]);
  });
});
