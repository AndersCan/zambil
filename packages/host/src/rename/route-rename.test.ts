import { describe, expect, test } from "vite-plus/test";
import { type Either, right } from "@zambil/core/either";
import { type FormFakes, formFakes } from "../server/form-fakes.ts";
import { notePath, renamePath } from "../server/route-notes.ts";
import type { ReadNoteFile, RenameNoteText, SaveRefused } from "../server/host-types.ts";
import {
  type RenameRequestBody,
  renameStaleMessage,
  routeRename,
  type RouteRenameOptions,
  routeRenamePage,
  type RouteRenamePageOptions,
} from "./route-rename.ts";
import { contentHash } from "../edit/content-hash.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { renamePage } from "./rename-form.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const token = "test-token";
const noteFile = "notes/a b.md";
const current = "Line one\nLine two\n";
const changed = "Line one\nLine two changed\n";
const newName = "fresh";
const refusedMessage = "Front matter is invalid.";
const staleAnswer: Either<SaveRefused, string> = { ok: false, error: { kind: "stale" } };
const refusedAnswer: Either<SaveRefused, string> = {
  ok: false,
  error: { kind: "refused", message: refusedMessage },
};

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

function filesOf(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function readFrom(files: Map<string, string>): ReadNoteFile {
  return (path) => files.get(path);
}

function pageOptions(notes: readonly Note[], files: Map<string, string>): RouteRenamePageOptions {
  return { notes, read: readFrom(files), token };
}

interface RenameOptionsForOptions {
  files: Map<string, string>;
  rename: RenameNoteText;
}

function renameOptionsFor(
  notes: readonly Note[],
  options: RenameOptionsForOptions,
): RouteRenameOptions {
  return { ...pageOptions(notes, options.files), rename: options.rename };
}

interface FormFields {
  name?: string;
  hash?: string;
  token?: string;
}

function formBody(fields: FormFields): string {
  const params = new URLSearchParams();
  if (fields.name !== undefined) params.append("name", fields.name);
  if (fields.hash !== undefined) params.append("hash", fields.hash);
  if (fields.token !== undefined) params.append("token", fields.token);
  return params.toString();
}

function formFor(note: Note, fields: FormFields): RenameRequestBody {
  return { requestPath: renamePath(note), body: formBody(fields) };
}

interface ExpectedBodyOptions {
  note: Note;
  hash: string;
  newName: string;
  message: string | undefined;
}

function expectedBody(options: ExpectedBodyOptions): string {
  return renamePage(
    { name: options.note.name, path: options.note.path, hash: options.hash },
    {
      action: renamePath(options.note),
      noteHref: notePath(options.note),
      token,
      newName: options.newName,
      message: options.message,
    },
  );
}

interface RenameThenChangeOptions {
  fakes: FormFakes;
  files: Map<string, string>;
  after: string | undefined;
}

/** The fake rename, then the note's file set to `after` (removed when `undefined`). */
function renameThenChange(options: RenameThenChangeOptions): RenameNoteText {
  return (...args: Parameters<RenameNoteText>) => {
    const answer = options.fakes.rename(...args);
    if (options.after === undefined) options.files.delete(noteFile);
    else options.files.set(noteFile, options.after);
    return answer;
  };
}

describe("routeRenamePage", () => {
  test("gives the note and a form that holds its name and the hash of its file", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const result = routeRenamePage(renamePath(note), pageOptions(notes, files));
    expect(result).toStrictEqual({
      ok: true,
      value: {
        note,
        body: expectedBody({
          note,
          hash: contentHash(current),
          newName: note.name,
          message: undefined,
        }),
      },
    });
  });

  test("gives undefined for a path that is not under /rename/", async () => {
    const notes = await loadNotes();
    const files = filesOf({ [noteFile]: current });
    const paths = ["/renamed/x", "/", `/edit/${encodeURIComponent(noteFile)}`];
    const results = paths.map((path) => routeRenamePage(path, pageOptions(notes, files)));
    expect(results).toStrictEqual(paths.map(() => ({ ok: true, value: undefined })));
  });

  test("decodes the whole rest of the path, so a path with a slash and a space finds its note", async () => {
    const notes = await loadNotes();
    const files = filesOf({ [noteFile]: current });
    const result = routeRenamePage(
      `/rename/${encodeURIComponent("notes/a b.md")}`,
      pageOptions(notes, files),
    );
    const note = noteAt(notes, { path: noteFile });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        note,
        body: expectedBody({
          note,
          hash: contentHash(current),
          newName: note.name,
          message: undefined,
        }),
      },
    });
  });

  test("gives undefined for an unknown note, and for /rename/ with no path after it", async () => {
    const notes = await loadNotes();
    const files = filesOf({ [noteFile]: current });
    const paths = ["/rename/", `/rename/${encodeURIComponent("notes/missing.md")}`];
    const results = paths.map((path) => routeRenamePage(path, pageOptions(notes, files)));
    expect(results).toStrictEqual(paths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives undefined when the file of a known note cannot be read", async () => {
    const notes = await loadNotes();
    const files = filesOf({});
    const note = noteAt(notes, { path: noteFile });
    const result = routeRenamePage(renamePath(note), pageOptions(notes, files));
    expect(result).toStrictEqual({ ok: true, value: undefined });
  });

  test("gives left with the request path for an escape that does not decode", async () => {
    const notes = await loadNotes();
    const files = filesOf({ [noteFile]: current });
    const result = routeRenamePage("/rename/%E0%A4%A", pageOptions(notes, files));
    expect(result).toStrictEqual({ ok: false, error: "cannot decode /rename/%E0%A4%A" });
  });
});

describe("routeRename", () => {
  test("renames the note with the posted name and hash and redirects to its new path", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "renamed", location: "/path/notes%2Ffresh.md?saved=1" },
      renames: [{ note, options: { newName, expectedHash: contentHash(current) } }],
    });
  });

  test("passes an empty posted name on as the empty string", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/empty.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    await routeRename(formFor(note, { name: "", hash: contentHash(current), token }), options);
    expect(fakes.renames).toStrictEqual([
      { note, options: { newName: "", expectedHash: contentHash(current) } },
    ]);
  });

  test("gives 400 for a body without a name or without a hash, and does not rename", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const bodies = [
      formBody({ hash: contentHash(current), token }),
      formBody({ name: newName, token }),
    ];
    const results = await Promise.all(
      bodies.map((body) => routeRename({ requestPath: renamePath(note), body }, options)),
    );
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: [
        { kind: "error", status: 400 },
        { kind: "error", status: 400 },
      ],
      renames: [],
    });
  });

  test("gives 403 for a body without a token", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ name: newName, hash: contentHash(current) });
    const result = await routeRename({ requestPath: renamePath(note), body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 403 },
      renames: [],
    });
  });

  test("gives 403 for a wrong token, and for any token when the run's token is empty", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const files = filesOf({ [noteFile]: current });
    const wrong = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token: "Test-Token" }),
      renameOptionsFor(notes, { files, rename: fakes.rename }),
    );
    const emptyRunToken = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token: "" }),
      { ...renameOptionsFor(notes, { files, rename: fakes.rename }), token: "" },
    );
    expect({ results: [wrong, emptyRunToken], renames: fakes.renames }).toStrictEqual({
      results: [
        { kind: "error", status: 403 },
        { kind: "error", status: 403 },
      ],
      renames: [],
    });
  });

  test("gives 400 for a request path that is not under /rename/ or does not decode", async () => {
    const notes = await loadNotes();
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ name: newName, hash: contentHash(current), token });
    const requestPaths = ["/renamed/x", "/", "/rename/%E0%A4%A"];
    const results = await Promise.all(
      requestPaths.map((requestPath) => routeRename({ requestPath, body }, options)),
    );
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: requestPaths.map(() => ({ kind: "error", status: 400 })),
      renames: [],
    });
  });

  test("gives 404 for an unknown note, and for a known note whose file cannot be read", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const body = formBody({ name: newName, hash: contentHash(current), token });
    const unknown = await routeRename(
      { requestPath: `/rename/${encodeURIComponent("notes/missing.md")}`, body },
      renameOptionsFor(notes, { files: filesOf({ [noteFile]: current }), rename: fakes.rename }),
    );
    const unreadable = await routeRename(
      { requestPath: renamePath(note), body },
      renameOptionsFor(notes, { files: filesOf({}), rename: fakes.rename }),
    );
    expect({ results: [unknown, unreadable], renames: fakes.renames }).toStrictEqual({
      results: [
        { kind: "error", status: 404 },
        { kind: "error", status: 404 },
      ],
      renames: [],
    });
  });

  test("gives 409 with the stale message and the form when the posted hash is not the file's hash", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const fakes = formFakes({ rename: right("notes/fresh.md") });
    const options = renameOptionsFor(notes, {
      files: filesOf({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash("old\n"), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 409,
        note,
        body: expectedBody({
          note,
          hash: contentHash(current),
          newName,
          message: renameStaleMessage,
        }),
      },
      renames: [],
    });
  });

  test("gives 409 with the hash of the file as read again when rename says stale", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const fakes = formFakes({ rename: staleAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThenChange({ fakes, files, after: changed }),
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 409,
        note,
        body: expectedBody({
          note,
          hash: contentHash(changed),
          newName,
          message: renameStaleMessage,
        }),
      },
      renames: [{ note, options: { newName, expectedHash: contentHash(current) } }],
    });
  });

  test("gives 422 with the refusal message and the hash of the file as read again when rename refuses", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const fakes = formFakes({ rename: refusedAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThenChange({ fakes, files, after: changed }),
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 422,
        note,
        body: expectedBody({
          note,
          hash: contentHash(changed),
          newName,
          message: refusedMessage,
        }),
      },
      renames: [{ note, options: { newName, expectedHash: contentHash(current) } }],
    });
  });

  test("gives 404 when rename refuses and the file is gone when read again", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const fakes = formFakes({ rename: refusedAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThenChange({ fakes, files, after: undefined }),
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });

  test("gives 404 when rename is stale and the file is gone when read again", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const fakes = formFakes({ rename: staleAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThenChange({ fakes, files, after: undefined }),
    });
    const result = await routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });

  test("rejects with the same reason when rename rejects", async () => {
    const notes = await loadNotes();
    const note = noteAt(notes, { path: noteFile });
    const files = filesOf({ [noteFile]: current });
    const failing: RenameNoteText = () => Promise.reject(new Error("disk full"));
    const outcome = routeRename(
      formFor(note, { name: newName, hash: contentHash(current), token }),
      renameOptionsFor(notes, { files, rename: failing }),
    );
    await expect(outcome).rejects.toThrow("disk full");
  });
});
