import { describe, expect, test } from "vite-plus/test";
import { notePath, routeNote } from "./route-notes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { writeTestRepo } from "@zambil/core/write-test-repo";

async function sampleNotes(): Promise<readonly Note[]> {
  const root = await writeTestRepo({
    "coding/typescript-style.md": "---\ndescription: Style.\n---\nUse strict types.\n",
    "notes/a b.md": "---\ndescription: Spaced.\n---\nBody.\n",
    "notes/café.md": "---\ndescription: Accented.\n---\nBody.\n",
    "notes/100%.md": "---\ndescription: Percent.\n---\nBody.\n",
    'notes/a&b<c>"d.md': "---\ndescription: Escapes.\n---\nBody.\n",
    "notes/Plain.md": "---\ndescription: Capital.\n---\nBody.\n",
  });
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(loaded.error.message);
  return loaded.value.notes;
}

describe("routeNote round trip", () => {
  test("routeNote gives back each sample note from its notePath", async () => {
    const notes = await sampleNotes();
    for (const note of notes) {
      expect(routeNote(notePath(note), { notes })).toStrictEqual({ ok: true, value: note });
    }
  });
});

describe("routeNote branches", () => {
  test("gives undefined when the request path is only the prefix without its slash", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path", { notes })).toStrictEqual({ ok: true, value: undefined });
  });

  test("gives undefined for another prefix even when the rest names a note", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/other/notes%2Fa%20b.md", { notes })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined when the decoded text is only a prefix of a note path", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/notes%2Fa.md", { notes })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives an error with the request path for an escape that does not decode", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/%E0%A4%A", { notes })).toStrictEqual({
      ok: false,
      error: "cannot decode /path/%E0%A4%A",
    });
  });
});
