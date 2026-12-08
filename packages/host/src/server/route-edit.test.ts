import { describe, expect, test } from "vite-plus/test";
import { editPath, routeEdit, routeSave, savePath, staleMessage } from "./route-edit.ts";
import type { ReadNoteFile, SaveNoteText } from "./host-types.ts";
import { createHash } from "node:crypto";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { notePath } from "./route-notes.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const token = "test-token";
const plusFile = "notes/a+b.md";
const noteFile = "notes/a b.md";

async function loadNotes(): Promise<readonly Note[]> {
  const root = await writeTestRepo({
    "notes/a+b.md": "---\ndescription: Plus.\n---\nBody.\n",
    "notes/a b.md": "---\ndescription: Spaced.\n---\nBody.\n",
  });
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(loaded.error.message);
  return loaded.value.notes;
}

interface NoteAtOptions {
  path: string;
}

function noteAt(notes: readonly Note[], options: NoteAtOptions): Note {
  const found = notes.find((note) => note.path === options.path);
  if (found === undefined) throw new Error(`no note at ${options.path}`);
  return found;
}

function hashOf(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function formBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

function filesFrom(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function readerOf(files: Map<string, string>): ReadNoteFile {
  return (path) => files.get(path);
}

describe("routeEdit edges", () => {
  test("decodes a plus sign literally, so a note named a+b.md is found", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: plusFile });
    const files = filesFrom({ [plusFile]: "Text\n" });
    const result = routeEdit(editPath(note), { notes, read: readerOf(files), token });
    expect(result).toStrictEqual({ ok: true, value: { note, body: expect.any(String) } });
  });

  test("hashes the text it shows, so the hidden field matches the file", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const text = "Café\r\nline\n";
    const files = filesFrom({ [noteFile]: text });
    const result = routeEdit(editPath(note), { notes, read: readerOf(files), token });
    if (!result.ok || result.value === undefined) throw new Error("no editor page");
    expect(result.value.body).toMatch(`name="hash" value="${hashOf(text)}"`);
  });

  test("gives undefined for the bare /edit/ prefix with no path", async () => {
    const notes = await loadNotes();
    const files = filesFrom({ [noteFile]: "Text\n" });
    expect(routeEdit("/edit/", { notes, read: readerOf(files), token })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("routeSave edges", () => {
  test("saves a note whose path has a space, and locates the result at its page", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const current = "Old\n";
    const files = filesFrom({ [noteFile]: current });
    const calls: string[] = [];
    const save: SaveNoteText = (saved, request) => {
      calls.push(saved.path, request.text);
      return Promise.resolve({ ok: true, value: undefined });
    };
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\n", hash: hashOf(current), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "saved", location: `${notePath(note)}?saved=1` });
    expect(calls).toStrictEqual([noteFile, "New\n"]);
  });

  test("gives 404 when the file is gone after a stale result, rather than an editor", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => {
      files.delete(noteFile);
      return Promise.resolve({ ok: false, error: { kind: "stale" } });
    };
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });

  test("gives 404 when the file is gone after a refusal", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => {
      files.delete(noteFile);
      return Promise.resolve({ ok: false, error: { kind: "refused", message: "No." } });
    };
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });

  test("a stale result shows the staleMessage with the posted text in the editor", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => Promise.resolve({ ok: false, error: { kind: "stale" } });
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "Posted\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    if (result.kind !== "page") throw new Error(`got ${result.kind}`);
    expect(result.body).toMatch(`<p class="error" role="alert">${staleMessage}</p>`);
    expect(result.body).toMatch(">\nPosted\n</textarea>");
  });

  test("a stale result links to the edit page to discard the text and reload", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => Promise.resolve({ ok: false, error: { kind: "stale" } });
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "Posted\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    if (result.kind !== "page") throw new Error(`got ${result.kind}`);
    expect(result.body).toMatch(
      `<a href="${editPath(note)}">Discard my text and reload the note</a></p></section>`,
    );
  });

  test("a successful save redirects to the note with saved=1", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => Promise.resolve({ ok: true, value: undefined });
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "saved", location: `${notePath(note)}?saved=1` });
  });

  test("gives 400 for a path not under /save/, even with a valid token", async () => {
    const notes = await loadNotes();
    const files = filesFrom({ [noteFile]: "Old\n" });
    const save: SaveNoteText = () => Promise.resolve({ ok: true, value: undefined });
    const result = await routeSave(
      {
        requestPath: "/path/x",
        body: formBody({ text: "New\n", hash: hashOf("Old\n"), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
  });
});

describe("routeSave missing token", () => {
  test("gives 403 when the body has no token field, as for a wrong token", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const calls: string[] = [];
    const save: SaveNoteText = () => {
      calls.push("save");
      return Promise.resolve({ ok: true, value: undefined });
    };
    const result = await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\n", hash: hashOf("Old\n") }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(result).toStrictEqual({ kind: "error", status: 403 });
    expect(calls).toStrictEqual([]);
  });

  test("gives 400 when text is missing and the token is also missing", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesFrom({ [noteFile]: "Old\n" });
    const result = await routeSave(
      { requestPath: savePath(note), body: formBody({ hash: hashOf("Old\n") }) },
      {
        notes,
        read: readerOf(files),
        token,
        save: () => Promise.resolve({ ok: true, value: undefined }),
      },
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
  });
});
