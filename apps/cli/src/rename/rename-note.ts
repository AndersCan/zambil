import { left, right } from "@zambil/core/either";
import { applyRename } from "@zambil/core/apply-rename";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { findNote } from "@zambil/core/find-note";
import { planRename } from "@zambil/core/plan-rename";
import type { RenameFiles } from "@zambil/core/apply-rename";

/** The note to rename, its new name, how to read a file by its repo-relative path (`undefined` when it cannot be read), whether a file is valid UTF-8, and where the writes go. */
export interface RenameNoteOptions {
  name: string;
  newName: string;
  read: (path: string) => string | undefined;
  isUtf8: (path: string) => boolean;
  files: RenameFiles;
}

/** The note's path after the rename, and how many other notes had their links rewritten. */
export interface RenamedNote {
  to: string;
  updatedNotes: number;
}

/**
 * Renames the note with the name `options.name` to `options.newName` and rewrites the links to it in every note,
 * all or nothing. A name that no note has, or that more than one note has, gives `left` and writes nothing.
 */
export function renameNote(
  repo: ConfigurationRepo,
  options: RenameNoteOptions,
): Either<string, RenamedNote> {
  const lookup = findNote(repo, { name: options.name });
  if (lookup.kind === "missing") return left(`No note is named "${options.name}".`);
  if (lookup.kind === "ambiguous") {
    const paths = lookup.notes.map((note) => note.path);
    const listed = paths.join(", ");
    return left(
      `The name "${options.name}" is used by more than one note: ${listed}. Make the names unique first.`,
    );
  }
  const planned = planRename(lookup.note, { repo, newName: options.newName, read: options.read });
  if (!planned.ok) return left(planned.error);
  // Only the files the rename writes are checked: a file it leaves as it is may hold any bytes.
  const written = [planned.value.from, ...planned.value.rewrites.map((rewrite) => rewrite.path)];
  for (const path of written) {
    if (!options.isUtf8(path)) {
      return left(`${path} is not valid UTF-8, so zambil cannot rewrite it.`);
    }
  }
  const isSelfChanged = options.read(planned.value.from) !== planned.value.text;
  const applied = applyRename(planned.value, { files: options.files });
  if (!applied.ok) return left(applied.error);
  const updatedNotes = planned.value.rewrites.length + (isSelfChanged ? 1 : 0);
  return right({ to: planned.value.to, updatedNotes });
}
