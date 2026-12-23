import { describe, expect, test } from "vite-plus/test";
import { editPath, routeEdit, routeSave, savePath, staleMessage } from "./route-edit.ts";
import type { ReadNoteFile, SaveNoteText } from "./host-types.ts";
import { createHash } from "node:crypto";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { Note } from "@zambil/core/note";
import { notePath } from "./route-notes.ts";

const token = "test-token";
const plusFile = "notes/a+b.md";
const noteFile = "notes/a b.md";

function loadNotes(): readonly Note[] {
  const loaded = loadRepo("/repo", {
    files: memoryRepoFiles("/repo", {
      "notes/a+b.md": "---\ndescription: Plus.\n---\nBody.\n",
      "notes/a b.md": "---\ndescription: Spaced.\n---\nBody.\n",
    }),
  });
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
  test("decodes a plus sign literally, so a note named a+b.md is found", () => {
    const notes = loadNotes();
    const note = noteAt(notes, { path: plusFile });
    const files = filesFrom({ [plusFile]: "Text\n" });
    const result = routeEdit(editPath(note), { notes, read: readerOf(files), token });
    expect(result).toStrictEqual({ ok: true, value: { note, body: expect.any(String) } });
  });

  test("hashes the text it shows, so the hidden field matches the file", () => {
    const notes = loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const text = "Café\r\nline\n";
    const files = filesFrom({ [noteFile]: text });
    const result = routeEdit(editPath(note), { notes, read: readerOf(files), token });
    if (!result.ok || result.value === undefined) throw new Error("no editor page");
    expect(result.value.body).toMatch(`name="hash" value="${hashOf(text)}"`);
  });

  test("gives undefined for the bare /edit/ prefix with no path", () => {
    const notes = loadNotes();
    const files = filesFrom({ [noteFile]: "Text\n" });
    expect(routeEdit("/edit/", { notes, read: readerOf(files), token })).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("routeSave edges", () => {
  test("saves a note whose path has a space, and locates the result at its page", async () => {
    const notes = loadNotes();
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

  test("saves a mixed-ending note with no edit as it is, keeping its CRLF lines", async () => {
    const notes = loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const current = "Top\nLine one\r\nLine two\n";
    const files = filesFrom({ [noteFile]: current });
    const calls: string[] = [];
    const save: SaveNoteText = (_saved, request) => {
      calls.push(request.text);
      return Promise.resolve({ ok: true, value: undefined });
    };
    await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "Top\nLine one\nLine two\n", hash: hashOf(current), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(calls).toStrictEqual([current]);
  });

  test.each([
    {
      name: "a mixed body",
      current: "---\ndescription: A.\n---\n\nline one\nline two\r\nline three\r\n",
      saved: "---\ndescription: A.\n---\n\nline one\nline 2\r\nline three\r\n",
    },
    {
      name: "LF frontmatter and a CRLF body",
      current: "---\ndescription: A.\n---\n\r\nline one\r\nline two\r\nline three\r\n",
      saved: "---\ndescription: A.\n---\n\r\nline one\r\nline 2\r\nline three\r\n",
    },
  ])(
    "an edit of one line in a note with $name keeps every other line",
    async ({ current, saved }) => {
      const notes = loadNotes();
      const note = noteAt(notes, { path: noteFile });
      const files = filesFrom({ [noteFile]: current });
      const calls: string[] = [];
      const save: SaveNoteText = (_saved, request) => {
        calls.push(request.text);
        return Promise.resolve({ ok: true, value: undefined });
      };
      const text = "---\ndescription: A.\n---\n\nline one\nline 2\nline three\n";
      await routeSave(
        { requestPath: savePath(note), body: formBody({ text, hash: hashOf(current), token }) },
        { notes, read: readerOf(files), token, save },
      );
      expect(calls).toStrictEqual([saved]);
    },
  );

  test("saves an edit of an all-CRLF note with CRLF line endings", async () => {
    const notes = loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const current = "Old\r\nText\r\n";
    const files = filesFrom({ [noteFile]: current });
    const calls: string[] = [];
    const save: SaveNoteText = (_saved, request) => {
      calls.push(request.text);
      return Promise.resolve({ ok: true, value: undefined });
    };
    await routeSave(
      {
        requestPath: savePath(note),
        body: formBody({ text: "New\nText\n", hash: hashOf(current), token }),
      },
      { notes, read: readerOf(files), token, save },
    );
    expect(calls).toStrictEqual(["New\r\nText\r\n"]);
  });

  test("gives 404 when the file is gone after a stale result, rather than an editor", async () => {
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
    const notes = loadNotes();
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
