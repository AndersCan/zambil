import { createHash, timingSafeEqual } from "node:crypto";
import { type Either, left, right } from "@zambil/core/either";
import type { ReadNoteFile, SaveNoteText } from "./host-types.ts";
import { contentHash } from "../edit/content-hash.ts";
import { editPage } from "../edit/edit-page.ts";
import { lineDiff } from "../edit/line-diff.ts";
import type { Note } from "@zambil/core/note";
import { notePath } from "./route-notes.ts";
import { parseSaveForm } from "../edit/parse-save-form.ts";
import { renderDiff } from "../edit/render-diff.ts";

const editPrefix = "/edit/";
const savePrefix = "/save/";

/** The editor's address for a note: `/edit/` and its repo-relative path through `encodeURIComponent`. */
export function editPath(note: Note): string {
  return `/edit/${encodeURIComponent(note.path)}`;
}

/** Where the editor posts for a note: `/save/` and its repo-relative path through `encodeURIComponent`. */
export function savePath(note: Note): string {
  return `/save/${encodeURIComponent(note.path)}`;
}

/** The repo's notes, how to read a note file now, and this run's token. */
export interface RouteEditOptions {
  notes: readonly Note[];
  read: ReadNoteFile;
  token: string;
}

/** The note being edited and the body of its editor page. */
export interface EditPageResult {
  note: Note;
  body: string;
}

/** The editor for `/edit/<encoded path>`, or `undefined` for other paths, unknown notes and unreadable files. */
export function routeEdit(
  requestPath: string,
  options: RouteEditOptions,
): Either<string, EditPageResult | undefined> {
  if (!requestPath.startsWith(editPrefix)) return right(undefined);
  const decoded = decodeAfterPrefix(requestPath, { prefix: editPrefix });
  if (!decoded.ok) return decoded;
  const requestedPath = decoded.value;
  const note = options.notes.find((candidate) => candidate.path === requestedPath);
  if (note === undefined) return right(undefined);
  const text = options.read(note.path);
  if (text === undefined) return right(undefined);
  const body = editorFor(note, {
    text,
    hash: contentHash(text),
    token: options.token,
    message: undefined,
    diff: undefined,
  });
  return right({ note, body });
}

/** A save request: the request path and the posted body. */
export interface SaveRequestBody {
  requestPath: string;
  body: string;
}

/** The notes, how to read a note file now, this run's token, and how to save a note's new text. */
export interface RouteSaveOptions extends RouteEditOptions {
  save: SaveNoteText;
}

/**
 * What a save gives: `saved` redirects to the note's page; `page` shows the editor again with the
 * status; `error` is a plain error status.
 */
export type SaveResult =
  | { kind: "saved"; location: string }
  | { kind: "page"; status: 409 | 422; note: Note; body: string }
  | { kind: "error"; status: 400 | 403 | 404 };

/** Shown with the diff when the file changed after the editor loaded it. */
export const staleMessage =
  "This note changed on disk after you opened it. The diff shows the file now (-) against your text (+). Save again to replace it.";

interface PostedTextOptions {
  posted: string;
}

/** The posted text, which has only `\n`, with the line endings of the note's file. A text with no edit is the file's own. */
function withLineEndingsOf(current: string, options: PostedTextOptions): string {
  const { posted } = options;
  if (posted === current.replaceAll("\r\n", "\n")) return current;
  return current.includes("\r\n") ? posted.replaceAll("\n", "\r\n") : posted;
}

/** Saves a posted note, checking the body, token, path, file and hash in turn; see `SaveResult` for each outcome. */
export async function routeSave(
  request: SaveRequestBody,
  options: RouteSaveOptions,
): Promise<SaveResult> {
  const form = parseSaveForm(request.body);
  if (!form.ok) return { kind: "error", status: form.error === "missing token" ? 403 : 400 };
  if (!tokenAccepted({ posted: form.value.token, expected: options.token })) {
    return { kind: "error", status: 403 };
  }
  if (!request.requestPath.startsWith(savePrefix)) return { kind: "error", status: 400 };
  const decoded = decodeAfterPrefix(request.requestPath, { prefix: savePrefix });
  if (!decoded.ok) return { kind: "error", status: 400 };
  const requestedPath = decoded.value;
  const note = options.notes.find((candidate) => candidate.path === requestedPath);
  if (note === undefined) return { kind: "error", status: 404 };
  const current = options.read(note.path);
  if (current === undefined) return { kind: "error", status: 404 };
  if (form.value.hash !== contentHash(current)) {
    return conflictPage(note, { posted: form.value.text, current, token: options.token });
  }
  const text = withLineEndingsOf(current, { posted: form.value.text });
  const outcome = await options.save(note, { text, expectedHash: form.value.hash });
  if (outcome.ok) return { kind: "saved", location: `${notePath(note)}?saved=1` };
  const now = options.read(note.path);
  if (now === undefined) return { kind: "error", status: 404 };
  const refusal = outcome.error;
  if (refusal.kind === "stale") {
    return conflictPage(note, { posted: form.value.text, current: now, token: options.token });
  }
  return {
    kind: "page",
    status: 422,
    note,
    body: editorFor(note, {
      text: form.value.text,
      hash: contentHash(now),
      token: options.token,
      message: refusal.message,
      diff: undefined,
    }),
  };
}

interface EditorOptions {
  text: string;
  hash: string;
  token: string;
  message: string | undefined;
  diff: string | undefined;
}

function editorFor(note: Note, options: EditorOptions): string {
  return editPage(
    { name: note.name, path: note.path, text: options.text, hash: options.hash },
    {
      saveHref: savePath(note),
      editHref: editPath(note),
      noteHref: notePath(note),
      token: options.token,
      message: options.message,
      diff: options.diff,
    },
  );
}

interface ConflictOptions {
  posted: string;
  current: string;
  token: string;
}

function conflictPage(note: Note, options: ConflictOptions): SaveResult {
  const diff = renderDiff(lineDiff(options.current, { after: options.posted }));
  return {
    kind: "page",
    status: 409,
    note,
    body: editorFor(note, {
      text: options.posted,
      hash: contentHash(options.current),
      token: options.token,
      message: staleMessage,
      diff,
    }),
  };
}

interface DecodeAfterPrefixOptions {
  prefix: string;
}

function decodeAfterPrefix(
  requestPath: string,
  options: DecodeAfterPrefixOptions,
): Either<string, string> {
  try {
    return right(decodeURIComponent(requestPath.slice(options.prefix.length)));
  } catch {
    return left(`cannot decode ${requestPath}`);
  }
}

/** The token a form posted, and this run's token. */
export interface TokenAcceptedOptions {
  posted: string;
  expected: string;
}

/** Whether a posted token is this run's token, compared in constant time. An empty run token accepts nothing. */
export function tokenAccepted(options: TokenAcceptedOptions): boolean {
  if (options.expected === "") return false;
  const posted = digestOf(options.posted);
  const expected = digestOf(options.expected);
  return timingSafeEqual(posted, expected);
}

function digestOf(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}
