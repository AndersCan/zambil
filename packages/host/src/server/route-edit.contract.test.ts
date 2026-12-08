import { describe, expect, test } from "vite-plus/test";
import {
  type EditPageResult,
  editPath,
  routeEdit,
  type RouteEditOptions,
  routeSave,
  type RouteSaveOptions,
  savePath,
  type SaveRequestBody,
  type SaveResult,
  staleMessage,
} from "./route-edit.ts";
import type { ReadNoteFile, SaveNoteOptions, SaveNoteText, SaveRefused } from "./host-types.ts";
import { createHash } from "node:crypto";
import type { Either } from "@zambil/core/either";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { notePath } from "./route-notes.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const token = "test-token";
const noteFile = "notes/a b.md";
const otherFile = "notes/plain.md";

async function loadNotes(): Promise<readonly Note[]> {
  const root = await writeTestRepo({
    "notes/a b.md": "---\ndescription: Spaced.\n---\nBody.\n",
    "notes/plain.md": "---\ndescription: Plain.\n---\nBody.\n",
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

async function fixture(): Promise<{ notes: readonly Note[]; note: Note; plain: Note }> {
  const notes = await loadNotes();
  return {
    notes,
    note: noteAt(notes, { path: noteFile }),
    plain: noteAt(notes, { path: otherFile }),
  };
}

function memoryFiles(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function memoryRead(files: Map<string, string>): ReadNoteFile {
  return (path) => files.get(path);
}

function hashOf(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

interface FormFields {
  text?: string;
  hash?: string;
  token?: string;
}

function formBody(fields: FormFields): string {
  const params = new URLSearchParams();
  if (fields.text !== undefined) params.append("text", fields.text);
  if (fields.hash !== undefined) params.append("hash", fields.hash);
  if (fields.token !== undefined) params.append("token", fields.token);
  return params.toString();
}

function postSave(note: Note, fields: FormFields): SaveRequestBody {
  return { requestPath: savePath(note), body: formBody(fields) };
}

interface SaveCall {
  note: Note;
  request: SaveNoteOptions;
}

interface RecordingSaveOptions {
  outcome: Either<SaveRefused, void>;
}

function recordingSave(calls: SaveCall[], options: RecordingSaveOptions): SaveNoteText {
  const { outcome } = options;
  return (note: Note, saveOptions: SaveNoteOptions) => {
    calls.push({ note, request: saveOptions });
    return Promise.resolve(outcome);
  };
}

const savedOutcome: Either<SaveRefused, void> = { ok: true, value: undefined };
const staleOutcome: Either<SaveRefused, void> = { ok: false, error: { kind: "stale" } };

interface SaveOptionsForOptions {
  files: Map<string, string>;
  save: SaveNoteText;
}

function saveOptionsFor(notes: readonly Note[], options: SaveOptionsForOptions): RouteSaveOptions {
  return { notes, read: memoryRead(options.files), token, save: options.save };
}

interface EditOptionsForOptions {
  files: Map<string, string>;
}

function editOptionsFor(notes: readonly Note[], options: EditOptionsForOptions): RouteEditOptions {
  return { notes, read: memoryRead(options.files), token };
}

function bodyOf(result: Either<string, EditPageResult | undefined>): string {
  if (!result.ok || result.value === undefined) throw new Error("no editor page");
  return result.value.body;
}

function pageBody(result: SaveResult): string {
  if (result.kind !== "page") throw new Error(`no editor page, got ${result.kind}`);
  return result.body;
}

describe("routeEdit contract", () => {
  test("gives the note and an editor for its file text when the path is its encoded path", async () => {
    const { notes, note } = await fixture();
    const text = "Line one\nLine two\n";
    const files = memoryFiles({ [noteFile]: text });
    const result = routeEdit(editPath(note), editOptionsFor(notes, { files }));
    expect(result).toStrictEqual({ ok: true, value: { note, body: expect.any(String) } });
    const body = bodyOf(result);
    expect(body).toMatch(`name="hash" value="${hashOf(text)}"`);
    expect(body).toMatch(`name="token" value="${token}"`);
    expect(body).toMatch(">\nLine one\nLine two\n</textarea>");
    expect(body).not.toMatch('class="error"');
    expect(body).not.toMatch('class="conflict"');
  });

  test("the editor posts to the note's save path and cancels to its page", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    const body = bodyOf(routeEdit(editPath(note), editOptionsFor(notes, { files })));
    expect(body).toMatch(`<form class="editor" method="post" action="${savePath(note)}">`);
    expect(body).toMatch(`<a href="${notePath(note)}">Cancel</a>`);
  });

  test("gives an editor with an empty textarea for a file that is empty but readable", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: "" });
    const result = routeEdit(editPath(note), editOptionsFor(notes, { files }));
    expect(result).toStrictEqual({ ok: true, value: { note, body: expect.any(String) } });
    const body = bodyOf(result);
    expect(body).toMatch(`name="hash" value="${hashOf("")}"`);
    expect(body).toMatch(">\n</textarea>");
  });

  test("gives undefined for any request path that is not under /edit/", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    const options = editOptionsFor(notes, { files });
    const otherPaths = [
      "/",
      "/edit",
      `/save/${encodeURIComponent(note.path)}`,
      `/path/${encodeURIComponent(note.path)}`,
    ];
    const results = otherPaths.map((path) => routeEdit(path, options));
    expect(results).toStrictEqual(otherPaths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives undefined for an unknown note", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    const path = `/edit/${encodeURIComponent("notes/missing.md")}`;
    expect(routeEdit(path, editOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives undefined for a note whose file cannot be read", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [otherFile]: "Other\n" });
    expect(routeEdit(editPath(note), editOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("matches the note path exactly, so a different case gives undefined", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    const path = `/edit/${encodeURIComponent("notes/A b.md")}`;
    expect(routeEdit(path, editOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives an error for an escape that does not decode", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    expect(routeEdit("/edit/%E0%A4%A", editOptionsFor(notes, { files }))).toStrictEqual({
      ok: false,
      error: expect.any(String),
    });
  });

  test("gives undefined, not an error, for a bad escape under another path", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: "Text\n" });
    expect(routeEdit("/save/%E0%A4%A", editOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("routeSave contract", () => {
  test("step 6 saves once with the note, the posted text and the posted hash, then redirects to the note page", async () => {
    const { notes, note } = await fixture();
    const current = "Line one\nLine two\n";
    const posted = "Line one\nLine three\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const save = recordingSave(calls, { outcome: savedOutcome });
    const result = await routeSave(
      postSave(note, { text: posted, hash: hashOf(current), token }),
      saveOptionsFor(notes, { files, save }),
    );
    expect(result).toStrictEqual({ kind: "saved", location: `${notePath(note)}?saved=1` });
    expect(calls).toStrictEqual([
      { note, request: { text: posted, expectedHash: hashOf(current) } },
    ]);
  });

  test("step 1: a body that parseSaveForm refuses gives 400 and save is not called", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const bodies = [formBody({ hash: hashOf(current), token }), formBody({ text: "x", token }), ""];
    const results = await Promise.all(
      bodies.map((body) => routeSave({ requestPath: savePath(note), body }, options)),
    );
    expect(results).toStrictEqual(bodies.map(() => ({ kind: "error", status: 400 })));
    const missingToken = await routeSave(
      { requestPath: savePath(note), body: formBody({ text: "x", hash: hashOf(current) }) },
      options,
    );
    expect(missingToken).toStrictEqual({ kind: "error", status: 403 });
    expect(calls).toStrictEqual([]);
  });

  test("step 2: an empty options.token gives 403, even when the posted token is also empty", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options: RouteSaveOptions = {
      ...saveOptionsFor(notes, { files, save: recordingSave(calls, { outcome: savedOutcome }) }),
      token: "",
    };
    const result = await routeSave(
      postSave(note, { text: "New\n", hash: hashOf(current), token: "" }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 403 });
    expect(calls).toStrictEqual([]);
  });

  test("step 2: a posted token other than options.token gives 403, and the comparison is exact", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const postedTokens = ["", "Test-Token", "test-token ", "test-token-x"];
    const results = await Promise.all(
      postedTokens.map((posted) =>
        routeSave(postSave(note, { text: "New\n", hash: hashOf(current), token: posted }), options),
      ),
    );
    expect(results).toStrictEqual(postedTokens.map(() => ({ kind: "error", status: 403 })));
    expect(calls).toStrictEqual([]);
  });

  test("step 3: a path that does not decode gives 400, and a path not under /save/ gives 400", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const body = formBody({ text: "New\n", hash: hashOf(current), token });
    const results = await Promise.all([
      routeSave({ requestPath: "/save/%E0%A4%A", body }, options),
      routeSave({ requestPath: editPath(note), body }, options),
    ]);
    expect(results).toStrictEqual([
      { kind: "error", status: 400 },
      { kind: "error", status: 400 },
    ]);
    expect(calls).toStrictEqual([]);
  });

  test("step 3: an unknown note gives 404", async () => {
    const { notes } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const requestPath = `/save/${encodeURIComponent("notes/missing.md")}`;
    const body = formBody({ text: "New\n", hash: hashOf(current), token });
    expect(await routeSave({ requestPath, body }, options)).toStrictEqual({
      kind: "error",
      status: 404,
    });
    expect(calls).toStrictEqual([]);
  });

  test("step 4: a file that cannot be read gives 404, even with a hash that would not match", async () => {
    const { notes, note } = await fixture();
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [otherFile]: "Other\n" });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const result = await routeSave(
      postSave(note, { text: "New\n", hash: hashOf("anything\n"), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
    expect(calls).toStrictEqual([]);
  });

  test("earlier checks win: a refused body with a wrong token gives 400, not 403", async () => {
    const { notes, note } = await fixture();
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: "Text\n" });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const result = await routeSave(
      { requestPath: savePath(note), body: formBody({ hash: "x", token: "wrong" }) },
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
    expect(calls).toStrictEqual([]);
  });

  test("earlier checks win: a wrong token gives 403 before a bad path, an unknown note or an unreadable file", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const wrongToken = formBody({ text: "New\n", hash: hashOf(current), token: "wrong" });
    const unreadableOptions = saveOptionsFor(notes, {
      files: memoryFiles({}),
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const results = await Promise.all([
      routeSave({ requestPath: "/edit/x", body: wrongToken }, options),
      routeSave(
        { requestPath: `/save/${encodeURIComponent("notes/missing.md")}`, body: wrongToken },
        options,
      ),
      routeSave(
        postSave(note, { text: "New\n", hash: hashOf("x"), token: "wrong" }),
        unreadableOptions,
      ),
    ]);
    expect(results).toStrictEqual([
      { kind: "error", status: 403 },
      { kind: "error", status: 403 },
      { kind: "error", status: 403 },
    ]);
    expect(calls).toStrictEqual([]);
  });

  test("step 5: a hash other than the file's hash gives 409 with the editor, the diff and the file's hash, and save is not called", async () => {
    const { notes, note } = await fixture();
    const current = "Line one\nLine two\n";
    const posted = "Line one\nLine two changed\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const result = await routeSave(
      postSave(note, { text: posted, hash: hashOf("old\n"), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "page", status: 409, note, body: expect.any(String) });
    const body = pageBody(result);
    expect(body).toMatch(`<p class="error" role="alert">${staleMessage}</p>`);
    expect(body).toMatch('<section class="conflict" aria-label="Changes on disk">');
    expect(body).toMatch(
      '<span class="same">  Line one</span>\n<span class="removed">- Line two</span>\n<span class="added">+ Line two changed</span>',
    );
    expect(body).toMatch(/class="error"[\s\S]*class="conflict"[\s\S]*<form/);
    expect(body).toMatch(`name="hash" value="${hashOf(current)}"`);
    expect(body).toMatch(`name="token" value="${token}"`);
    expect(body).toMatch(">\nLine one\nLine two changed\n</textarea>");
    expect(calls).toStrictEqual([]);
  });

  test("step 5: a hash that differs from the file's hash only by case gives 409", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const result = await routeSave(
      postSave(note, { text: "New\n", hash: hashOf(current).toUpperCase(), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "page", status: 409, note, body: expect.any(String) });
    expect(calls).toStrictEqual([]);
  });

  test("step 5: an empty file and an empty posted text give a 409 diff of No changes.", async () => {
    const { notes, note } = await fixture();
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: "" });
    const options = saveOptionsFor(notes, {
      files,
      save: recordingSave(calls, { outcome: savedOutcome }),
    });
    const result = await routeSave(
      postSave(note, { text: "", hash: hashOf("was here\n"), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "page", status: 409, note, body: expect.any(String) });
    expect(pageBody(result)).toMatch("<p>No changes.</p>");
    expect(calls).toStrictEqual([]);
  });

  test("step 6: a stale result from save gives 409 with staleMessage and the file's hash", async () => {
    const { notes, note } = await fixture();
    const current = "Text\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const save = recordingSave(calls, { outcome: staleOutcome });
    const result = await routeSave(
      postSave(note, { text: "New\n", hash: hashOf(current), token }),
      saveOptionsFor(notes, { files, save }),
    );
    expect(result).toStrictEqual({ kind: "page", status: 409, note, body: expect.any(String) });
    const body = pageBody(result);
    expect(body).toMatch(`<p class="error" role="alert">${staleMessage}</p>`);
    expect(body).toMatch(`name="hash" value="${hashOf(current)}"`);
    expect(calls).toHaveLength(1);
  });

  test("step 6: save gets the text with each LF made CRLF when the file has a CRLF", async () => {
    const { notes, note } = await fixture();
    const current = "Line one\r\nLine two\r\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const save = recordingSave(calls, { outcome: savedOutcome });
    const result = await routeSave(
      postSave(note, { text: "Line one\r\nLine three\r\n", hash: hashOf(current), token }),
      saveOptionsFor(notes, { files, save }),
    );
    expect(result).toStrictEqual({ kind: "saved", location: `${notePath(note)}?saved=1` });
    expect(calls).toStrictEqual([
      { note, request: { text: "Line one\r\nLine three\r\n", expectedHash: hashOf(current) } },
    ]);
  });

  test("step 6: save gets LF text when the file has no CRLF, even if the posted text had CRLF", async () => {
    const { notes, note } = await fixture();
    const current = "Line one\nLine two\n";
    const calls: SaveCall[] = [];
    const files = memoryFiles({ [noteFile]: current });
    const save = recordingSave(calls, { outcome: savedOutcome });
    const result = await routeSave(
      postSave(note, { text: "Line one\r\nLine three\r\n", hash: hashOf(current), token }),
      saveOptionsFor(notes, { files, save }),
    );
    expect(result).toStrictEqual({ kind: "saved", location: `${notePath(note)}?saved=1` });
    expect(calls).toStrictEqual([
      { note, request: { text: "Line one\nLine three\n", expectedHash: hashOf(current) } },
    ]);
  });

  test("step 6: a refusal gives 422 with the message, the posted text and the hash of the file after the refusal, and no diff", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: "Line one\n" });
    const calls: SaveCall[] = [];
    const refused: Either<SaveRefused, void> = {
      ok: false,
      error: { kind: "refused", message: "Front matter is invalid." },
    };
    const save: SaveNoteText = (saveNote, request) => {
      calls.push({ note: saveNote, request });
      files.set(noteFile, "Changed\n");
      return Promise.resolve(refused);
    };
    const result = await routeSave(
      postSave(note, { text: "Posted\n", hash: hashOf("Line one\n"), token }),
      saveOptionsFor(notes, { files, save }),
    );
    expect(result).toStrictEqual({ kind: "page", status: 422, note, body: expect.any(String) });
    const body = pageBody(result);
    expect(body).toMatch('<p class="error" role="alert">Front matter is invalid.</p>');
    expect(body).toMatch(`name="hash" value="${hashOf("Changed\n")}"`);
    expect(body).toMatch(">\nPosted\n</textarea>");
    expect(body).not.toMatch('class="conflict"');
    expect(calls).toHaveLength(1);
  });
});
