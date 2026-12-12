import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { planRename } from "./plan-rename.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

interface PlanForOptions {
  path: string;
  newName: string;
}

async function planFor(files: Record<string, string>, options: PlanForOptions) {
  const loaded = loadRepo(await writeTestRepo(files));
  if (!loaded.ok) throw new Error(loaded.error.message);
  const repo: ConfigurationRepo = loaded.value;
  const note = repo.notes.find((candidate) => candidate.path === options.path);
  if (note === undefined) throw new Error(`no note at ${options.path}`);
  return planRename(note, {
    repo,
    newName: options.newName,
    read: (filePath) => files[filePath],
  });
}

describe("rename keeps an existing error that the rename does not change", () => {
  test("a note whose invalid expires quotes its own old name is renamed", async () => {
    const result = await planFor(
      { "old.md": "---\nexpires: old\n---\nBody.\n" },
      { path: "old.md", newName: "new" },
    );
    expect(result.ok).toBe(true);
  });
});
