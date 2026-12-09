import { describe, expect, test } from "vite-plus/test";
import {
  folderPath,
  newNotePath,
  notePath,
  renamePath,
  routeFolder,
  routeNote,
} from "./route-notes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { NoteFolder } from "../nav/note-tree.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const treeRoot: NoteFolder = { name: "", path: "", folders: [], notes: [] };
const treeA: NoteFolder = { name: "a", path: "a", folders: [], notes: [] };
const treeAB: NoteFolder = { name: "b", path: "a/b", folders: [], notes: [] };
const treeSpaced: NoteFolder = { name: "my notes", path: "my notes", folders: [], notes: [] };
treeA.folders = [treeAB];
treeRoot.folders = [treeA, treeSpaced];

describe("folderPath", () => {
  test("gives / for the root", () => {
    expect(folderPath("")).toStrictEqual("/");
  });

  test("encodes a nested path as one component", () => {
    expect(folderPath("a/b")).toStrictEqual("/folder/a%2Fb");
  });

  test("encodes a space as %20", () => {
    expect(folderPath("my notes")).toStrictEqual("/folder/my%20notes");
  });
});

describe("routeFolder branches", () => {
  test("gives the root for /", () => {
    expect(routeFolder("/", { tree: treeRoot })).toStrictEqual({ ok: true, value: treeRoot });
  });

  test("gives a nested folder by its plain or encoded slash", () => {
    expect(routeFolder("/folder/a/b", { tree: treeRoot })).toStrictEqual({
      ok: true,
      value: treeAB,
    });
    expect(routeFolder("/folder/a%2Fb", { tree: treeRoot })).toStrictEqual({
      ok: true,
      value: treeAB,
    });
  });

  test("gives undefined for an empty /folder/ rather than the root", () => {
    expect(routeFolder("/folder/", { tree: treeRoot })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for a missing folder and for another prefix", () => {
    expect(routeFolder("/folder/missing", { tree: treeRoot })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(routeFolder("/path/a", { tree: treeRoot })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives an error with the request path for an escape that does not decode", () => {
    expect(routeFolder("/folder/%E0%A4%A", { tree: treeRoot })).toStrictEqual({
      ok: false,
      error: "cannot decode /folder/%E0%A4%A",
    });
  });
});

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

describe("newNotePath", () => {
  test("gives /new/ for the root", () => {
    expect(newNotePath("")).toStrictEqual("/new/");
  });

  test("encodes a nested folder as one component", () => {
    expect(newNotePath("my notes/a")).toStrictEqual("/new/my%20notes%2Fa");
  });
});

describe("renamePath", () => {
  test("encodes the note's path as one component after /rename/", async () => {
    const notes = await sampleNotes();
    const spaced = notes.find((note) => note.path === "notes/a b.md");
    if (spaced === undefined) throw new Error("the sample has notes/a b.md");
    expect(renamePath(spaced)).toStrictEqual("/rename/notes%2Fa%20b.md");
  });
});
