import type { Either } from "../either.ts";
import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import { nodeNoteFilesIo } from "./note-files-io.ts";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** The one file in this folder that may touch the file system. */
const allowedFile = "note-files-io.ts";

const importPattern = /(?:from|import\()\s*"(?<target>[^"]+)"/g;

/** Whether an import reaches the file system, by `node:fs`, `fs`, their `/promises` forms, or the shared text reader. */
function reachesFileSystem(target: string): boolean {
  return /^(node:)?fs(\/promises)?$/.test(target) || target.endsWith("read-text-file.ts");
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
    const targets = [...source.value.matchAll(importPattern)].map(
      (match) => match.groups?.target ?? "",
    );
    if (targets.some(reachesFileSystem)) offenders.push(name);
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

  test("the scan finds the file system import when nothing is allowed", () => {
    const offenders = fileSystemImportsOutside(here, {
      list: listFolder,
      readText: nodeNoteFilesIo.readText,
      allowed: "",
    });
    expect(offenders).toEqual([allowedFile]);
  });
});
