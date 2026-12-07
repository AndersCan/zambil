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

interface NoteWithPathOptions {
  path: string;
}

function noteWithPath(notes: readonly Note[], options: NoteWithPathOptions): Note {
  const found = notes.find((note) => note.path === options.path);
  if (found === undefined) throw new Error(`no note at ${options.path}`);
  return found;
}

describe("notePath contract", () => {
  test("is the slash-led path, encoded as one component, with a trailing slash", async () => {
    const notes = await sampleNotes();
    expect(notePath(noteWithPath(notes, { path: "coding/typescript-style.md" }))).toStrictEqual(
      "/path/coding%2Ftypescript-style.md",
    );
  });

  test("encodes a space as %20", async () => {
    const notes = await sampleNotes();
    expect(notePath(noteWithPath(notes, { path: "notes/a b.md" }))).toStrictEqual(
      "/path/notes%2Fa%20b.md",
    );
  });

  test("encodes a non-ASCII name as UTF-8 percent escapes", async () => {
    const notes = await sampleNotes();
    expect(notePath(noteWithPath(notes, { path: "notes/café.md" }))).toStrictEqual(
      "/path/notes%2Fcaf%C3%A9.md",
    );
  });

  test("encodes a percent sign in the name as %25", async () => {
    const notes = await sampleNotes();
    expect(notePath(noteWithPath(notes, { path: "notes/100%.md" }))).toStrictEqual(
      "/path/notes%2F100%25.md",
    );
  });

  test("encodes &, <, > and quotes in the name", async () => {
    const notes = await sampleNotes();
    expect(notePath(noteWithPath(notes, { path: 'notes/a&b<c>"d.md' }))).toStrictEqual(
      "/path/notes%2Fa%26b%3Cc%3E%22d.md",
    );
  });
});

describe("routeNote contract", () => {
  test("gives the note whose path is the decoded text after /path/", async () => {
    const notes = await sampleNotes();
    const note = noteWithPath(notes, { path: "coding/typescript-style.md" });
    expect(routeNote("/path/coding%2Ftypescript-style.md", { notes })).toStrictEqual({
      ok: true,
      value: note,
    });
  });

  test("finds a note in a slash folder when the slash is encoded", async () => {
    const notes = await sampleNotes();
    const note = noteWithPath(notes, { path: "notes/a b.md" });
    expect(routeNote("/path/notes%2Fa%20b.md", { notes })).toStrictEqual({ ok: true, value: note });
  });

  test("decodes a non-ASCII name", async () => {
    const notes = await sampleNotes();
    const note = noteWithPath(notes, { path: "notes/café.md" });
    expect(routeNote("/path/notes%2Fcaf%C3%A9.md", { notes })).toStrictEqual({
      ok: true,
      value: note,
    });
  });

  test("decodes a percent sign in the name", async () => {
    const notes = await sampleNotes();
    const note = noteWithPath(notes, { path: "notes/100%.md" });
    expect(routeNote("/path/notes%2F100%25.md", { notes })).toStrictEqual({
      ok: true,
      value: note,
    });
  });

  test("decodes &, <, > and quotes in the name", async () => {
    const notes = await sampleNotes();
    const note = noteWithPath(notes, { path: 'notes/a&b<c>"d.md' });
    expect(routeNote("/path/notes%2Fa%26b%3Cc%3E%22d.md", { notes })).toStrictEqual({
      ok: true,
      value: note,
    });
  });

  test("matches the path exactly, so a different letter case gives no note", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/notes%2Fplain.md", { notes })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for a missing note", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/notes%2Fmissing.md", { notes })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for /path/ with nothing after it", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/", { notes })).toStrictEqual({ ok: true, value: undefined });
  });

  test("gives undefined for a request path with another prefix", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/notes/coding%2Ftypescript-style.md", { notes })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives an error for an escape that does not decode", async () => {
    const notes = await sampleNotes();
    expect(routeNote("/path/%E0%A4%A", { notes })).toStrictEqual({
      ok: false,
      error: expect.any(String),
    });
  });
});
