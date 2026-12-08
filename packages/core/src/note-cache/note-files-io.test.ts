import { afterAll, describe, expect, test } from "vite-plus/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodeNoteFilesIo } from "./note-files-io.ts";
import { tmpdir } from "node:os";

const scratchFolders: string[] = [];

afterAll(() => {
  for (const folder of scratchFolders) rmSync(folder, { recursive: true, force: true });
});

function makeScratchFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "zambil-io-"));
  scratchFolders.push(folder);
  return folder;
}

describe("nodeNoteFilesIo", () => {
  test("reads a file as text, and returns the error of a missing file as a value", () => {
    const folder = makeScratchFolder();
    const path = join(folder, "note.md");
    writeFileSync(path, "Hello.\n");
    const read = nodeNoteFilesIo.readText(path);
    const missing = nodeNoteFilesIo.readText(join(folder, "missing.md"));
    expect({ read, isMissingError: !missing.ok && missing.error instanceof Error }).toEqual({
      read: { ok: true, value: "Hello.\n" },
      isMissingError: true,
    });
  });

  test("returns the size and times of a file, and an error for a missing file", () => {
    const folder = makeScratchFolder();
    const path = join(folder, "note.md");
    writeFileSync(path, "abc");
    const stat = nodeNoteFilesIo.stat(path);
    const missing = nodeNoteFilesIo.stat(join(folder, "missing.md"));
    expect({
      size: stat.ok ? stat.value.size : undefined,
      hasTimes: stat.ok && stat.value.mtimeMs > 0 && stat.value.ctimeMs > 0,
      isMissing: !missing.ok,
    }).toEqual({ size: 3, hasTimes: true, isMissing: true });
  });

  test("creates the parent folder and writes the text without leaving a temporary file", () => {
    const folder = makeScratchFolder();
    const path = join(folder, "nested", "cache", "notes.json");
    const written = nodeNoteFilesIo.writeText(path, "{}");
    expect({
      written,
      text: nodeNoteFilesIo.readText(path),
      entries: readdirSync(join(folder, "nested", "cache")),
    }).toEqual({
      written: { ok: true, value: undefined },
      text: { ok: true, value: "{}" },
      entries: ["notes.json"],
    });
  });

  test("returns an error and removes its temporary file when the write fails", () => {
    const folder = makeScratchFolder();
    const path = join(folder, "notes.json");
    mkdirSync(path);
    const written = nodeNoteFilesIo.writeText(path, "{}");
    expect({
      isError: !written.ok,
      leftovers: readdirSync(folder).filter((name) => name.endsWith(".partial")),
      isFolderKept: existsSync(path),
    }).toEqual({ isError: true, leftovers: [], isFolderKept: true });
  });
});
