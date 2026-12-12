import { left, right, wrap } from "@zambil/core/either";
import { applyRename } from "@zambil/core/apply-rename";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import type { Note } from "@zambil/core/note";
import { planRename } from "@zambil/core/plan-rename";
import type { RenameFiles } from "@zambil/core/apply-rename";
import type { SaveRefused } from "@zambil/host/host-types";

/** The note to rename, its new name, and the `contentHash` of its file when the rename form was loaded. */
export interface RenameNoteRequest {
  note: Note;
  newName: string;
  expectedHash: string;
}

/**
 * How to load the repo, how to read a file by its repo-relative path (`undefined` when it cannot be read),
 * where the writes go, how to index the repo after a rename, and where to report.
 */
export interface RenameNoteTextOptions {
  reload: () => Either<string, ConfigurationRepo>;
  read: (path: string) => string | undefined;
  /** Whether a file's bytes are valid UTF-8. Checked only for the files the rename writes; defaults to true. */
  isUtf8?: (path: string) => boolean;
  files: RenameFiles;
  index: (repo: ConfigurationRepo) => Promise<Either<string, unknown>>;
  warn: (message: string) => void;
}

interface FindCurrentNoteOptions {
  repo: ConfigurationRepo;
  note: Note;
}

function findCurrentNote(options: FindCurrentNoteOptions): Note | undefined {
  return options.repo.notes.find(
    (candidate) => candidate.name === options.note.name && candidate.path === options.note.path,
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface WarnIndexFailureOptions {
  warn: RenameNoteTextOptions["warn"];
  path: string;
  reason: string;
}

function warnIndexFailure(options: WarnIndexFailureOptions): void {
  options.warn(
    `${options.path}: warning: zambil cannot add the note to the index for similar notes: ${options.reason}`,
  );
}

/**
 * Renames a note and rewrites the links to it in every note, all or nothing, once its file still has
 * `expectedHash`. Gives the note's new repo-relative path. A refusal writes nothing; a failed reload or index
 * after the write is only reported with `warn`.
 */
export async function renameNoteText(
  request: RenameNoteRequest,
  options: RenameNoteTextOptions,
): Promise<Either<SaveRefused, string>> {
  const loaded = options.reload();
  if (!loaded.ok) return left({ kind: "refused", message: loaded.error });
  const repo = loaded.value;
  const current = findCurrentNote({ repo, note: request.note });
  if (current === undefined) return left({ kind: "stale" });
  const checkedText = options.read(request.note.path);
  if (checkedText === undefined || contentHash(checkedText) !== request.expectedHash) {
    return left({ kind: "stale" });
  }
  const planned = planRename(current, {
    repo,
    newName: request.newName,
    read: (path) => (path === request.note.path ? checkedText : options.read(path)),
  });
  if (!planned.ok) return left({ kind: "refused", message: planned.error });
  const isUtf8 = options.isUtf8 ?? (() => true);
  for (const path of [
    planned.value.from,
    ...planned.value.rewrites.map((rewrite) => rewrite.path),
  ]) {
    if (!isUtf8(path)) {
      return left({
        kind: "refused",
        message: `${path} is not valid UTF-8, so zambil cannot rewrite it.`,
      });
    }
  }
  const applied = applyRename(planned.value, { files: options.files });
  if (!applied.ok) return left({ kind: "refused", message: applied.error });

  const newPath = planned.value.to;
  const reloaded = options.reload();
  if (!reloaded.ok) {
    warnIndexFailure({ warn: options.warn, path: newPath, reason: reloaded.error });
    return right(newPath);
  }
  const indexed = await wrap(options.index(reloaded.value));
  if (!indexed.ok) {
    warnIndexFailure({ warn: options.warn, path: newPath, reason: describeError(indexed.error) });
  } else if (!indexed.value.ok) {
    warnIndexFailure({ warn: options.warn, path: newPath, reason: indexed.value.error });
  }
  return right(newPath);
}
