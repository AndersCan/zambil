import { describe, expect, test } from "vite-plus/test";
import { folderPath, notePath, routeFolder, routeNote } from "./route-notes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { NoteFolder } from "../nav/note-tree.ts";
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

const folderRoot: NoteFolder = { name: "", path: "", folders: [], notes: [] };
const folderA: NoteFolder = { name: "a", path: "a", folders: [], notes: [] };
const folderAB: NoteFolder = { name: "b", path: "a/b", folders: [], notes: [] };
const folderSpaced: NoteFolder = { name: "my notes", path: "my notes", folders: [], notes: [] };
const folderAccented: NoteFolder = { name: "café", path: "café", folders: [], notes: [] };
const folderPercent: NoteFolder = { name: "100%", path: "100%", folders: [], notes: [] };
const folderEscapes: NoteFolder = { name: 'a&b<c>"d', path: 'a&b<c>"d', folders: [], notes: [] };
const folderCapital: NoteFolder = { name: "A", path: "A", folders: [], notes: [] };

folderA.folders = [folderAB];
folderRoot.folders = [
  folderA,
  folderSpaced,
  folderAccented,
  folderPercent,
  folderEscapes,
  folderCapital,
];
const folderTree: NoteFolder = folderRoot;

describe("folderPath contract", () => {
  test("is / for the root, the empty path", () => {
    expect(folderPath("")).toStrictEqual("/");
  });

  test("is /folder/ and the path encoded as one component", () => {
    expect(folderPath("a")).toStrictEqual("/folder/a");
  });

  test("encodes a slash in the path as %2F", () => {
    expect(folderPath("a/b")).toStrictEqual("/folder/a%2Fb");
  });

  test("encodes a space as %20", () => {
    expect(folderPath("my notes")).toStrictEqual("/folder/my%20notes");
  });

  test("encodes a non-ASCII name as UTF-8 percent escapes", () => {
    expect(folderPath("café")).toStrictEqual("/folder/caf%C3%A9");
  });

  test("encodes a percent sign in the name as %25", () => {
    expect(folderPath("100%")).toStrictEqual("/folder/100%25");
  });

  test("encodes &, <, > and quotes in the name", () => {
    expect(folderPath('a&b<c>"d')).toStrictEqual("/folder/a%26b%3Cc%3E%22d");
  });
});

describe("routeFolder round trip", () => {
  test("routeFolder gives back each folder from its folderPath", () => {
    const folders = [
      folderRoot,
      folderA,
      folderAB,
      folderSpaced,
      folderAccented,
      folderPercent,
      folderEscapes,
      folderCapital,
    ];
    for (const folder of folders) {
      expect(routeFolder(folderPath(folder.path), { tree: folderTree })).toStrictEqual({
        ok: true,
        value: folder,
      });
    }
  });
});

describe("routeFolder contract", () => {
  test("gives the root for /", () => {
    expect(routeFolder("/", { tree: folderTree })).toStrictEqual({ ok: true, value: folderRoot });
  });

  test("gives the folder whose path is the decoded text after /folder/", () => {
    expect(routeFolder("/folder/a", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderA,
    });
  });

  test("decodes the whole text, so an encoded slash and a plain slash name the same folder", () => {
    expect(routeFolder("/folder/a%2Fb", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderAB,
    });
    expect(routeFolder("/folder/a/b", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderAB,
    });
  });

  test("decodes a space in the name", () => {
    expect(routeFolder("/folder/my%20notes", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderSpaced,
    });
  });

  test("decodes a non-ASCII name", () => {
    expect(routeFolder("/folder/caf%C3%A9", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderAccented,
    });
  });

  test("decodes a percent sign in the name", () => {
    expect(routeFolder("/folder/100%25", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderPercent,
    });
  });

  test("decodes &, <, > and quotes in the name", () => {
    expect(routeFolder("/folder/a%26b%3Cc%3E%22d", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderEscapes,
    });
  });

  test("matches the path with its letter case, so /folder/A and /folder/a are different folders", () => {
    expect(routeFolder("/folder/A", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderCapital,
    });
    expect(routeFolder("/folder/a", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: folderA,
    });
  });

  test("gives undefined for a missing folder", () => {
    expect(routeFolder("/folder/missing", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for /folder/ with nothing after it, not the root", () => {
    expect(routeFolder("/folder/", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for a request path that is /folder without its slash", () => {
    expect(routeFolder("/folder", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for a request path with another prefix", () => {
    expect(routeFolder("/path/a", { tree: folderTree })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives an error for an escape that does not decode", () => {
    expect(routeFolder("/folder/%E0%A4%A", { tree: folderTree })).toStrictEqual({
      ok: false,
      error: expect.any(String),
    });
  });
});
