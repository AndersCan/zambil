import { describe, expect, test } from "vite-plus/test";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadRepo } from "../repo/load-repo.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";
import { saveNote } from "./save-note.ts";
import type { SaveRequest } from "./save-note.ts";

const now = new Date(2026, 10, 27);

const files = {
  "skills/release/SKILL.md": "---\ndescription: Release a package.\n---\n\nSteps.\n",
};

interface SaveOptions {
  root: string;
}

function save(request: SaveRequest, options: SaveOptions) {
  const repo = loadRepo(options.root);
  if (!repo.ok) throw new Error(repo.error.message);
  const result = saveNote(request, { repo: repo.value, now });
  const summary = result.ok
    ? { saved: result.value.note.path, mode: result.value.mode, warnings: result.value.warnings }
    : { refused: result.error };
  return { root: options.root, summary };
}

describe("saveNote on disk", () => {
  test("refuses to change a note that is not UTF-8 and keeps its bytes", async () => {
    const root = await writeTestRepo(files);
    const path = join(root, "old.md");
    const bytes = Buffer.from("---\ndescription: Old.\n---\n\ncaf\xe9\n", "latin1");
    await writeFile(path, bytes);
    const requests: SaveRequest[] = [
      { mode: "verify", name: "old", expires: "2027-01-01" },
      { mode: "rewrite", name: "old", text: "", expiry: { kind: "none" } },
      { mode: "replace", name: "old", text: "New text.\n" },
    ];
    const refused = {
      reason: "invalid",
      message: "old.md is not valid UTF-8, so zambil cannot rewrite it. Convert it to UTF-8 first.",
    };
    const results = requests.map((request) => save(request, { root }).summary);
    expect(results).toEqual([{ refused }, { refused }, { refused }]);
    expect((await readFile(path)).equals(bytes)).toBe(true);
  });

  test("refuses a new folder that zambil would not read or that leaves the repo", async () => {
    const root = await writeTestRepo(files);
    await mkdir(join(root, "../outside"), { recursive: true });
    await symlink(join(root, "../outside"), join(root, "linked"));
    const folders = [
      "../outside",
      "/tmp",
      ".obsidian",
      "a/node_modules",
      "skills/release",
      "linked/deeper",
    ];
    const results = folders.map((folder) =>
      save(
        { mode: "create", name: "new", folder, text: "Text.", expiry: { kind: "none" } },
        { root },
      ),
    );
    expect(results.map((result) => result.summary)).toEqual([
      { refused: { reason: "invalid", message: "The folder ../outside is outside the repo." } },
      { refused: { reason: "invalid", message: "The folder /tmp is outside the repo." } },
      {
        refused: {
          reason: "invalid",
          message:
            "zambil does not read notes in .obsidian, because a part starts with . or is node_modules.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            "zambil does not read notes in a/node_modules, because a part starts with . or is node_modules.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            "skills/release is a skill folder, and its other files are not notes; pick another folder.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "linked is a symbolic link, and zambil writes only inside the repo.",
        },
      },
    ]);
  });
});
