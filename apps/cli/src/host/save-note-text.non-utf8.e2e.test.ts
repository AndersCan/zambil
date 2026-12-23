import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import { readFileSync, writeFileSync } from "node:fs";
import { contentHash } from "@zambil/host/content-hash";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { saveNoteText } from "./save-note-text.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

describe("host save on disk", () => {
  test("refuses an edit of a note that is not valid UTF-8 and keeps its bytes", async () => {
    const root = await writeTestRepo({ "old.md": "placeholder\n" });
    const path = join(root, "old.md");
    const bytes = Buffer.from("---\ndescription: Old.\n---\n\ncaf\xe9\n", "latin1");
    writeFileSync(path, bytes);
    const loaded = loadRepo(root);
    if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
    const note = loaded.value.notes.find((candidate) => candidate.path === "old.md");
    if (note === undefined) throw new Error("no note at old.md");
    const save = saveNoteText({
      reload: () => {
        const reloaded = loadRepo(root);
        return reloaded.ok ? right(reloaded.value) : left(reloaded.error.message);
      },
      index: () => Promise.resolve(right("skipped" as const)),
      now: () => new Date("2026-07-29T12:00:00Z"),
      warn: () => {},
    });

    const shown = readFileSync(path, "utf8");
    const saved = await save(note, { text: `${shown}More.\n`, expectedHash: contentHash(shown) });

    expect(saved).toEqual(
      left({
        kind: "refused",
        message:
          "old.md is not valid UTF-8, so zambil cannot rewrite it. Convert it to UTF-8 first.",
      }),
    );
    expect(readFileSync(path).equals(bytes)).toBe(true);
  });
});
