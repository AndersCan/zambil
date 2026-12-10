import { left, right, wrap } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { CreatedNote } from "@zambil/host/host-types";
import type { Either } from "@zambil/core/either";
import type { NewNoteRequest } from "@zambil/host/host-types";
import { newNoteText } from "./new-note-text.ts";
import type { Note } from "@zambil/core/note";
import { saveNote } from "@zambil/core/save-note";
import type { SaveRequest } from "@zambil/core/save-note";

/** How to load the repo, index it after a write, read the clock, and where to report. */
export interface CreateNoteTextOptions {
  reload: () => Either<string, ConfigurationRepo>;
  index: (repo: ConfigurationRepo) => Promise<Either<string, unknown>>;
  now: () => Date;
  warn: (message: string) => void;
  /** The install command for the note's hooks that are not connected yet, as `zambil save` prints it. */
  hint: (note: Note, repo: ConfigurationRepo) => Promise<string | undefined>;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The created note's path, and why the index could not take it. */
interface WarnIndexFailureOptions {
  path: string;
  reason: string;
}

function warnIndexFailure(
  warn: CreateNoteTextOptions["warn"],
  options: WarnIndexFailureOptions,
): void {
  warn(
    `${options.path}: warning: zambil cannot add the note to the index for similar notes: ${options.reason}`,
  );
}

/**
 * Creates a note from the new-note form and indexes the repo. Gives the path and the hook hint, or the
 * refusal, which writes nothing. A failed reload or index after the write is reported with `warn`.
 */
export async function createNoteText(
  request: NewNoteRequest,
  options: CreateNoteTextOptions,
): Promise<Either<string, CreatedNote>> {
  const loaded = options.reload();
  if (!loaded.ok) return left(loaded.error);
  const text = newNoteText(request.body, {
    description: request.description,
    hooks: request.hooks,
  });
  if (!text.ok) return left(text.error);
  const create: Extract<SaveRequest, { mode: "create" }> = {
    mode: "create",
    name: request.name,
    text: text.value,
    expiry: { kind: "none" },
  };
  if (request.folder !== "") create.folder = request.folder;
  const saved = saveNote(create, { repo: loaded.value, now: options.now() });
  if (!saved.ok) return left(saved.error.message);
  const { note } = saved.value;
  const path = note.path;
  const reloaded = options.reload();
  if (!reloaded.ok) {
    warnIndexFailure(options.warn, { path, reason: reloaded.error });
    return right({ path });
  }
  const hint = await options.hint(note, reloaded.value);
  const indexed = await wrap(options.index(reloaded.value));
  if (!indexed.ok) {
    warnIndexFailure(options.warn, { path, reason: describeError(indexed.error) });
  } else if (!indexed.value.ok) {
    warnIndexFailure(options.warn, { path, reason: indexed.value.error });
  }
  return right(hint === undefined ? { path } : { path, hint });
}
