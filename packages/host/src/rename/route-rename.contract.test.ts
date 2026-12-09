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
const otherFile = "notes/plain.md";
const current = "Line one\nLine two\n";
const changed = "Line one\nLine two changed\n";
const newName = "new name";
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

async function fixture(): Promise<{ notes: readonly Note[]; note: Note }> {
  const notes = await loadNotes();
  return { notes, note: noteAt(notes, { path: noteFile }) };
}

function memoryFiles(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function memoryRead(files: Map<string, string>): ReadNoteFile {
  return (path) => files.get(path);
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

function postRename(note: Note, fields: FormFields): RenameRequestBody {
  return { requestPath: renamePath(note), body: formBody(fields) };
}

interface PageOptionsForOptions {
  files: Map<string, string>;
}

function pageOptionsFor(
  notes: readonly Note[],
  options: PageOptionsForOptions,
): RouteRenamePageOptions {
  return { notes, read: memoryRead(options.files), token };
}

interface RenameOptionsForOptions {
  files: Map<string, string>;
  rename: RenameNoteText;
}

function renameOptionsFor(
  notes: readonly Note[],
  options: RenameOptionsForOptions,
): RouteRenameOptions {
  return { ...pageOptionsFor(notes, { files: options.files }), rename: options.rename };
}

interface ExpectedPageOptions {
  note: Note;
  hash: string;
  newName: string;
  message: string | undefined;
}

function expectedPage(options: ExpectedPageOptions): string {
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

interface ChangingRenameOptions {
  fakes: FormFakes;
  files: Map<string, string>;
  after: string | undefined;
}

/** The fake rename, then the note's file set to `after` (removed when `undefined`), as a rename that changes the disk. */
function renameThen(options: ChangingRenameOptions): RenameNoteText {
  return async (...args: Parameters<RenameNoteText>) => {
    const answer = await options.fakes.rename(...args);
    if (options.after === undefined) options.files.delete(noteFile);
    else options.files.set(noteFile, options.after);
    return answer;
  };
}

describe("routeRenamePage contract", () => {
  test("gives the note and its rename form when the path is /rename/ and the encoded note path", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const result = routeRenamePage(renamePath(note), pageOptionsFor(notes, { files }));
    expect(result).toStrictEqual({
      ok: true,
      value: {
        note,
        body: expectedPage({
          note,
          hash: contentHash(current),
          newName: note.name,
          message: undefined,
        }),
      },
    });
  });

  test("gives undefined for any request path that does not start with /rename/", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const options = pageOptionsFor(notes, { files });
    const otherPaths = [
      "/",
      "/rename",
      `/edit/${encodeURIComponent(note.path)}`,
      `/path/${encodeURIComponent(note.path)}`,
    ];
    const results = otherPaths.map((path) => routeRenamePage(path, options));
    expect(results).toStrictEqual(otherPaths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives undefined for an unknown note, and for /rename/ with no path after it", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const options = pageOptionsFor(notes, { files });
    const paths = ["/rename/", `/rename/${encodeURIComponent("notes/missing.md")}`];
    const results = paths.map((path) => routeRenamePage(path, options));
    expect(results).toStrictEqual(paths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives undefined for a note whose file cannot be read", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [otherFile]: "Other\n" });
    expect(routeRenamePage(renamePath(note), pageOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("matches the note path exactly, so a different case gives undefined", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const path = `/rename/${encodeURIComponent("notes/A b.md")}`;
    expect(routeRenamePage(path, pageOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });

  test("gives left with cannot decode and the request path for an escape that does not decode", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    expect(routeRenamePage("/rename/%E0%A4%A", pageOptionsFor(notes, { files }))).toStrictEqual({
      ok: false,
      error: "cannot decode /rename/%E0%A4%A",
    });
  });

  test("gives undefined, not an error, for a bad escape under another path", async () => {
    const { notes } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    expect(routeRenamePage("/edit/%E0%A4%A", pageOptionsFor(notes, { files }))).toStrictEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("routeRename contract", () => {
  test("step 1: a body without a name or a hash gives 400, and rename is not called", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const bodies = [
      formBody({ hash: contentHash(current), token }),
      formBody({ name: newName, token }),
      "",
    ];
    const results = await Promise.all(
      bodies.map((body) => routeRename({ requestPath: renamePath(note), body }, options)),
    );
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: bodies.map(() => ({ kind: "error", status: 400 })),
      renames: [],
    });
  });

  test("step 1: a body without a token gives 403, and rename is not called", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ name: newName, hash: contentHash(current) });
    const result = await routeRename({ requestPath: renamePath(note), body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 403 },
      renames: [],
    });
  });

  test("step 1: when a body lacks both the name and the token, the absent name decides and it gives 400", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ hash: contentHash(current) });
    const result = await routeRename({ requestPath: renamePath(note), body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 400 },
      renames: [],
    });
  });

  test("step 1: an empty name is present, so the form is read and the rename gets an empty name", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/empty.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      postRename(note, { name: "", hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "renamed", location: "/path/notes%2Fempty.md?saved=1" },
      renames: [{ note, options: { newName: "", expectedHash: contentHash(current) } }],
    });
  });

  test("step 2: a posted token other than options.token gives 403, and the comparison is exact", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const postedTokens = ["", "Test-Token", "test-token ", "test-token-x"];
    const results = await Promise.all(
      postedTokens.map((posted) =>
        routeRename(
          postRename(note, { name: newName, hash: contentHash(current), token: posted }),
          options,
        ),
      ),
    );
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: postedTokens.map(() => ({ kind: "error", status: 403 })),
      renames: [],
    });
  });

  test("step 2: an empty options.token gives 403, even when the posted token is also empty", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options: RouteRenameOptions = {
      ...renameOptionsFor(notes, {
        files: memoryFiles({ [noteFile]: current }),
        rename: fakes.rename,
      }),
      token: "",
    };
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token: "" }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 403 },
      renames: [],
    });
  });

  test("step 3: a request path that does not start with /rename/ gives 400, and rename is not called", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ name: newName, hash: contentHash(current), token });
    const requestPaths = [`/edit/${encodeURIComponent(note.path)}`, "/rename", "/", notePath(note)];
    const results = await Promise.all(
      requestPaths.map((requestPath) => routeRename({ requestPath, body }, options)),
    );
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: requestPaths.map(() => ({ kind: "error", status: 400 })),
      renames: [],
    });
  });

  test("step 3: a path after /rename/ that does not decode gives 400, and rename is not called", async () => {
    const { notes } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ name: newName, hash: contentHash(current), token });
    const result = await routeRename({ requestPath: "/rename/%E0%A4%A", body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 400 },
      renames: [],
    });
  });

  test("step 4: no note has the decoded path, so 404, and rename is not called", async () => {
    const { notes } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const requestPath = `/rename/${encodeURIComponent("notes/missing.md")}`;
    const body = formBody({ name: newName, hash: contentHash(current), token });
    const result = await routeRename({ requestPath, body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 404 },
      renames: [],
    });
  });

  test("step 4: a note whose file read gives undefined gives 404, even with the hash of the text", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [otherFile]: "Other\n" }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 404 },
      renames: [],
    });
  });

  test("step 5: a posted hash other than the contentHash of the file now gives 409 with the stale message and the form, and rename is not called", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash("old\n"), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 409,
        note,
        body: expectedPage({
          note,
          hash: contentHash(current),
          newName,
          message: renameStaleMessage,
        }),
      },
      renames: [],
    });
  });

  test("earlier checks win: a body that fails parsing gives 400, not 403, with a wrong token", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const body = formBody({ hash: contentHash(current), token: "wrong" });
    const result = await routeRename({ requestPath: renamePath(note), body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 400 },
      renames: [],
    });
  });

  test("earlier checks win: a wrong token gives 403 before a bad path, an unknown note or an unreadable file", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const body = formBody({ name: newName, hash: contentHash(current), token: "wrong" });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const unreadableOptions = renameOptionsFor(notes, {
      files: memoryFiles({}),
      rename: fakes.rename,
    });
    const results = await Promise.all([
      routeRename({ requestPath: "/edit/x", body }, options),
      routeRename(
        { requestPath: `/rename/${encodeURIComponent("notes/missing.md")}`, body },
        options,
      ),
      routeRename({ requestPath: renamePath(note), body }, unreadableOptions),
    ]);
    expect({ results, renames: fakes.renames }).toStrictEqual({
      results: [
        { kind: "error", status: 403 },
        { kind: "error", status: 403 },
        { kind: "error", status: 403 },
      ],
      renames: [],
    });
  });

  test("earlier checks win: an unknown note gives 404 before the hash is compared", async () => {
    const { notes } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const requestPath = `/rename/${encodeURIComponent("notes/missing.md")}`;
    const body = formBody({ name: newName, hash: contentHash("old\n"), token });
    const result = await routeRename({ requestPath, body }, options);
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: { kind: "error", status: 404 },
      renames: [],
    });
  });

  test("after step 5, rename gets the note with the posted name and the posted hash", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(fakes.renames).toStrictEqual([
      { note, options: { newName, expectedHash: contentHash(current) } },
    ]);
  });

  test("a renamed result gives the new path through encodeURIComponent with ?saved=1 as its location", async () => {
    const { notes, note } = await fixture();
    const fakes = formFakes({ rename: right("notes/new name.md") });
    const options = renameOptionsFor(notes, {
      files: memoryFiles({ [noteFile]: current }),
      rename: fakes.rename,
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(result).toStrictEqual({
      kind: "renamed",
      location: "/path/notes%2Fnew%20name.md?saved=1",
    });
  });

  test("a stale result gives 409 with the stale message and the hash of the file as read again", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const fakes = formFakes({ rename: staleAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThen({ fakes, files, after: changed }),
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 409,
        note,
        body: expectedPage({
          note,
          hash: contentHash(changed),
          newName,
          message: renameStaleMessage,
        }),
      },
      renames: [{ note, options: { newName, expectedHash: contentHash(current) } }],
    });
  });

  test("a stale result, when the file read again gives undefined, gives 404", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const fakes = formFakes({ rename: staleAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThen({ fakes, files, after: undefined }),
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });

  test("a refused result gives 422 with its message and the hash of the file as read again", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const fakes = formFakes({ rename: refusedAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThen({ fakes, files, after: changed }),
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect({ result, renames: fakes.renames }).toStrictEqual({
      result: {
        kind: "page",
        status: 422,
        note,
        body: expectedPage({
          note,
          hash: contentHash(changed),
          newName,
          message: refusedMessage,
        }),
      },
      renames: [{ note, options: { newName, expectedHash: contentHash(current) } }],
    });
  });

  test("a refused result, when the file read again gives undefined, gives 404", async () => {
    const { notes, note } = await fixture();
    const files = memoryFiles({ [noteFile]: current });
    const fakes = formFakes({ rename: refusedAnswer });
    const options = renameOptionsFor(notes, {
      files,
      rename: renameThen({ fakes, files, after: undefined }),
    });
    const result = await routeRename(
      postRename(note, { name: newName, hash: contentHash(current), token }),
      options,
    );
    expect(result).toStrictEqual({ kind: "error", status: 404 });
  });
});
