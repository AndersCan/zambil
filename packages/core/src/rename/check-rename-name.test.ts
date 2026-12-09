import { describe, expect, test } from "vite-plus/test";
import { checkRenameName } from "./check-rename-name.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { loadRepo } from "../repo/load-repo.ts";
import type { Note } from "../note/note.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

async function loadNamed(files: Record<string, string>): Promise<ConfigurationRepo> {
  const loaded = loadRepo(await writeTestRepo(files));
  if (!loaded.ok) throw new Error(loaded.error.message);
  return loaded.value;
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const note = repo.notes.find((candidate) => candidate.path === options.path);
  if (note === undefined) throw new Error(`no note at ${options.path}`);
  return note;
}

describe("checkRenameName edges", () => {
  test("a note in a deeper folder keeps every folder of its path", async () => {
    const repo = await loadNamed({ "a/b/c/old.md": "Old." });
    const result = checkRenameName(noteAt(repo, { path: "a/b/c/old.md" }), {
      repo,
      newName: "fresh",
    });
    expect(result).toStrictEqual({ ok: true, value: "a/b/c/fresh.md" });
  });

  test("a note whose name differs from its filename is refused on its name, not its filename", async () => {
    const repo = await loadNamed({
      "notes/topic.md": "---\naliases: [headline]\n---\nTopic.",
      "notes/other.md": "Other.",
    });
    const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
      repo,
      newName: "headline",
    });
    expect(result).toStrictEqual({
      ok: false,
      error: 'The name "headline" is already used by notes/topic.md.',
    });
  });

  test("a new name that only changes the case of an alias of this note is refused as the same name", async () => {
    const repo = await loadNamed({ "notes/old.md": "Old." });
    const result = checkRenameName(noteAt(repo, { path: "notes/old.md" }), {
      repo,
      newName: "OLD",
    });
    expect(result).toStrictEqual({
      ok: false,
      error: '"OLD" is the name the note has now, apart from case. Pick another name.',
    });
  });

  test("a new name that is the same as an alias of another note in another folder is refused with that path", async () => {
    const repo = await loadNamed({
      "notes/one/old.md": "Old.",
      "notes/two/guide.md": "---\naliases: [Handbook]\n---\nGuide.",
    });
    const result = checkRenameName(noteAt(repo, { path: "notes/one/old.md" }), {
      repo,
      newName: "handbook",
    });
    expect(result).toStrictEqual({
      ok: false,
      error: 'The name "handbook" is already used by notes/two/guide.md.',
    });
  });

  test("a valid new name that no note uses gives the new path", async () => {
    const repo = await loadNamed({
      "notes/old.md": "Old.",
      "notes/fresh.md": "Fresh.",
    });
    const result = checkRenameName(noteAt(repo, { path: "notes/old.md" }), {
      repo,
      newName: "brand-new",
    });
    expect(result).toStrictEqual({ ok: true, value: "notes/brand-new.md" });
  });
});
