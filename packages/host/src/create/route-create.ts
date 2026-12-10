import type { CreatedNote, CreateNoteText } from "../server/host-types.ts";
import { type Either, left, right } from "@zambil/core/either";
import { findFolder, type NoteFolder } from "../nav/note-tree.ts";
import { folderPath, newNotePath } from "../server/route-notes.ts";
import { type NewNoteFields, newNotePage, parseNewNoteForm } from "./new-note-form.ts";
import { tokenAccepted } from "../server/route-edit.ts";

const newPrefix = "/new/";

/** The folder tree of the repo's notes, and this run's token. */
export interface RouteNewPageOptions {
  tree: NoteFolder;
  token: string;
}

/** The folder a note is made in, and the body of its new-note page. */
export interface NewPageResult {
  folder: NoteFolder;
  body: string;
}

/**
 * The empty new-note page for the folder named after `/new/`, decoded whole, with no hook ticked. `undefined` for other paths and
 * for folders that do not exist; an escape that does not decode is an error naming the request path.
 */
export function routeNewPage(
  requestPath: string,
  options: RouteNewPageOptions,
): Either<string, NewPageResult | undefined> {
  if (!requestPath.startsWith(newPrefix)) return right(undefined);
  const decoded = decodeFolderPath(requestPath);
  if (!decoded.ok) return decoded;
  const folder = findFolder(options.tree, { path: decoded.value });
  if (folder === undefined) return right(undefined);
  const body = formPageFor(folder, {
    fields: { name: "", description: "", body: "", hooks: [] },
    message: undefined,
    token: options.token,
  });
  return right({ folder, body });
}

/** A posted new-note form: the request path and the body. */
export interface CreateRequestBody {
  requestPath: string;
  body: string;
}

/** The folder tree, this run's token, and how to create a note. */
export interface RouteCreateOptions extends RouteNewPageOptions {
  create: CreateNoteText;
}

/**
 * What a create gives: `created` redirects to the new note's page; `page` shows the form again with the
 * status; `error` is a plain error status.
 */
export type CreateResult =
  | { kind: "created"; location: string }
  | { kind: "page"; status: 422; folder: NoteFolder; body: string }
  | { kind: "error"; status: 400 | 403 | 404 };

/**
 * Creates a note from a posted new-note form and says what to answer: a redirect, the form again with the
 * refusal (422), or a plain status. Checks run in order (form, token, path, folder); a rejected `create`
 * rejects this too. An unknown hook is a 400. `create` gets the form's hooks, and a refusal keeps them ticked.
 */
export async function routeCreate(
  request: CreateRequestBody,
  options: RouteCreateOptions,
): Promise<CreateResult> {
  const form = parseNewNoteForm(request.body);
  if (!form.ok) return { kind: "error", status: form.error === "missing token" ? 403 : 400 };
  if (!tokenAccepted({ posted: form.value.token, expected: options.token })) {
    return { kind: "error", status: 403 };
  }
  if (!request.requestPath.startsWith(newPrefix)) return { kind: "error", status: 400 };
  const decoded = decodeFolderPath(request.requestPath);
  if (!decoded.ok) return { kind: "error", status: 400 };
  const folder = findFolder(options.tree, { path: decoded.value });
  if (folder === undefined) return { kind: "error", status: 404 };
  const fields: NewNoteFields = {
    name: form.value.name,
    description: form.value.description,
    body: form.value.body,
    hooks: form.value.hooks,
  };
  const outcome = await options.create({ folder: folder.path, ...fields });
  if (outcome.ok) return { kind: "created", location: createdLocation(outcome.value) };
  return {
    kind: "page",
    status: 422,
    folder,
    body: formPageFor(folder, { fields, message: outcome.error, token: options.token }),
  };
}

/** The new note's page. A hint goes with `saved=1`, so the page shows it once and drops it on the next change. */
function createdLocation(created: CreatedNote): string {
  const page = `/path/${encodeURIComponent(created.path)}`;
  if (created.hint === undefined) return page;
  return `${page}?saved=1&hint=${encodeURIComponent(created.hint)}`;
}

function decodeFolderPath(requestPath: string): Either<string, string> {
  try {
    return right(decodeURIComponent(requestPath.slice(newPrefix.length)));
  } catch {
    return left(`cannot decode ${requestPath}`);
  }
}

interface FormPageOptions {
  fields: NewNoteFields;
  message: string | undefined;
  token: string;
}

function formPageFor(folder: NoteFolder, options: FormPageOptions): string {
  return newNotePage(options.fields, {
    action: newNotePath(folder.path),
    cancelHref: folderPath(folder.path),
    token: options.token,
    message: options.message,
  });
}
