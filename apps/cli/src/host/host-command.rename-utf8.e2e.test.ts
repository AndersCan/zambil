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
const oldText = "---\ndescription: Old note.\n---\nSelf: [[old-name]].\n";
const linkingPath = "cache/linking.md";
const linkingBytes = Buffer.concat([
  Buffer.from("See [[old-name]].\ncaf"),
  Buffer.from([0xe9]),
  Buffer.from("\n"),
]);

describe("host rename refuses files that are not valid UTF-8", () => {
  test("a linking note with a Latin-1 byte refuses the rename and is left unchanged", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: "placeholder\n" });
    writeFileSync(join(root, linkingPath), linkingBytes);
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
        index: async () => right("skipped" as const),
        warn: () => {},
      },
    );

    expect(result.ok).toBe(false);
    expect(readFileSync(join(root, linkingPath)).equals(linkingBytes)).toBe(true);
    expect(readFileSync(join(root, oldPath), "utf8")).toBe(oldText);
  });
});
