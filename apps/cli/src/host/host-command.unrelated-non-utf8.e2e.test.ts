import { describe, expect, test } from "vite-plus/test";
import { readFileSync, writeFileSync } from "node:fs";
import { left, right } from "@zambil/core/either";
import { contentHash } from "@zambil/host/content-hash";
import { join } from "node:path";
import { loadRepo, unsafeDiskRepoFiles } from "@zambil/core/load-repo";
import { readTextOrUndefined } from "./host-command.ts";
import { renameNoteText } from "./rename-note-text.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const oldPath = "ops/old-name.md";
const oldText = "---\ndescription: Old note.\n---\nSelf only.\n";
const unrelatedPath = "cache/unrelated.md";
const unrelatedBytes = Buffer.concat([Buffer.from("caf"), Buffer.from([0xe9]), Buffer.from("\n")]);

describe("host rename is not refused by an unrelated non-UTF-8 note", () => {
  test("a note with no links renames when another note holds a Latin-1 byte", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [unrelatedPath]: "placeholder\n" });
    writeFileSync(join(root, unrelatedPath), unrelatedBytes);
    const loaded = loadRepo(root);
    if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
    const note = loaded.value.notes.find((candidate) => candidate.path === oldPath);
    if (note === undefined) throw new Error(`no note at ${oldPath}`);

    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: contentHash(oldText) },
      {
        reload: () => {
          const reloaded = loadRepo(root);
          return reloaded.ok ? right(reloaded.value) : left(reloaded.error.message);
        },
        read: (path) => readTextOrUndefined(join(root, path)),
        isUtf8: (path) => unsafeDiskRepoFiles.isUtf8File(join(root, path)),
        files: repoFiles(root),
        index: () => Promise.resolve(right("skipped" as const)),
        warn: () => {},
      },
    );

    expect(result.ok).toBe(true);
    expect(readFileSync(join(root, "ops/new-name.md"), "utf8")).toBe(oldText);
    expect(readFileSync(join(root, unrelatedPath)).equals(unrelatedBytes)).toBe(true);
  });

  test("isUtf8File is false for a Latin-1 file and for a file that cannot be read", async () => {
    const root = await writeTestRepo({ [unrelatedPath]: "placeholder\n" });
    writeFileSync(join(root, unrelatedPath), unrelatedBytes);
    expect(unsafeDiskRepoFiles.isUtf8File(join(root, unrelatedPath))).toBe(false);
    expect(unsafeDiskRepoFiles.isUtf8File(join(root, "missing.md"))).toBe(false);
    expect(readTextOrUndefined(join(root, "missing.md"))).toBeUndefined();
  });
});
