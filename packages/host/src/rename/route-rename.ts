import { left, right } from "@zambil/core/either";
import { notePath, renamePath } from "../server/route-notes.ts";
import { parseRenameForm, renamePage } from "./rename-form.ts";
import type { ReadNoteFile, RenameNoteText } from "../server/host-types.ts";
import { contentHash } from "../edit/content-hash.ts";
import type { Either } from "@zambil/core/either";
import type { Note } from "@zambil/core/note";
import { tokenAccepted } from "../server/route-edit.ts";

const renamePrefix = "/rename/";

/** The repo's notes, how to read a note file now, and this run's token. */
export interface RouteRenamePageOptions {
  notes: readonly Note[];
  read: ReadNoteFile;
  token: string;
}

/** The note to rename, and the body of its rename page. */
export interface RenamePageResult {
  note: Note;
  body: string;
}

/** Shown on the rename form when the note's file changed after the form was loaded. */
export const renameStaleMessage =
  "This note changed on disk after you opened this page. Check the note, then rename it again.";

/**
 * The rename form for `/rename/<path>`, or `undefined` for other paths, unknown notes and unreadable files.
 * The path after `/rename/` is decoded whole and must equal a note's exact path; a bad escape gives `left`.
 */
export function routeRenamePage(
  requestPath: string,
  options: RouteRenamePageOptions,
): Either<string, RenamePageResult | undefined> {
  if (!requestPath.startsWith(renamePrefix)) return right(undefined);
  const decoded = decodeRenamePath(requestPath);
  if (!decoded.ok) return decoded;
  const requestedPath = decoded.value;
  const note = options.notes.find((candidate) => candidate.path === requestedPath);
  if (note === undefined) return right(undefined);
  const text = options.read(note.path);
  if (text === undefined) return right(undefined);
  const body = renameFormFor(note, {
    hash: contentHash(text),
    newName: note.name,
    message: undefined,
    token: options.token,
  });
  return right({ note, body });
}

/** A posted rename form: the request path and the body. */
export interface RenameRequestBody {
  requestPath: string;
  body: string;
}

/** The notes, how to read a note file now, this run's token, and how to rename a note. */
export interface RouteRenameOptions extends RouteRenamePageOptions {
  rename: RenameNoteText;
}

/**
 * What a rename gives: `renamed` redirects to the note's new page; `page` shows the form again with the
 * status; `error` is a plain error status.
 */
export type RenameResult =
  | { kind: "renamed"; location: string }
  | { kind: "page"; status: 409 | 422; note: Note; body: string }
  | { kind: "error"; status: 400 | 403 | 404 };

/**
 * Renames a note from a posted rename form and gives the outcome as a `RenameResult`. A stale hash or a stale
 * rename shows the form again with the file as now read; a rejected `rename` rejects this call too.
 */
export async function routeRename(
  request: RenameRequestBody,
  options: RouteRenameOptions,
): Promise<RenameResult> {
  const form = parseRenameForm(request.body);
  if (!form.ok) return { kind: "error", status: form.error === "missing token" ? 403 : 400 };
  if (!tokenAccepted({ posted: form.value.token, expected: options.token })) {
    return { kind: "error", status: 403 };
  }
  if (!request.requestPath.startsWith(renamePrefix)) return { kind: "error", status: 400 };
  const decoded = decodeRenamePath(request.requestPath);
  if (!decoded.ok) return { kind: "error", status: 400 };
  const requestedPath = decoded.value;
  const note = options.notes.find((candidate) => candidate.path === requestedPath);
  if (note === undefined) return { kind: "error", status: 404 };
  const current = options.read(note.path);
  if (current === undefined) return { kind: "error", status: 404 };
  const newName = form.value.name;
  if (form.value.hash !== contentHash(current)) {
    return stalePage(note, { current, newName, token: options.token });
  }
  const outcome = await options.rename(note, { newName, expectedHash: form.value.hash });
  if (outcome.ok) {
    return { kind: "renamed", location: `/path/${encodeURIComponent(outcome.value)}?saved=1` };
  }
  const now = options.read(note.path);
  if (now === undefined) return { kind: "error", status: 404 };
  const refusal = outcome.error;
  if (refusal.kind === "stale") {
    return stalePage(note, { current: now, newName, token: options.token });
  }
  return {
    kind: "page",
    status: 422,
    note,
    body: renameFormFor(note, {
      hash: contentHash(now),
      newName,
      message: refusal.message,
      token: options.token,
    }),
  };
}

interface RenameFormForOptions {
  hash: string;
  newName: string;
  message: string | undefined;
  token: string;
}

function renameFormFor(note: Note, options: RenameFormForOptions): string {
  return renamePage(
    { name: note.name, path: note.path, hash: options.hash },
    {
      action: renamePath(note),
      noteHref: notePath(note),
      token: options.token,
      newName: options.newName,
      message: options.message,
    },
  );
}

interface StalePageOptions {
  current: string;
  newName: string;
  token: string;
}

function stalePage(note: Note, options: StalePageOptions): RenameResult {
  return {
    kind: "page",
    status: 409,
    note,
    body: renameFormFor(note, {
      hash: contentHash(options.current),
      newName: options.newName,
      message: renameStaleMessage,
      token: options.token,
    }),
  };
}

function decodeRenamePath(requestPath: string): Either<string, string> {
  try {
    return right(decodeURIComponent(requestPath.slice(renamePrefix.length)));
  } catch {
    return left(`cannot decode ${requestPath}`);
  }
}
