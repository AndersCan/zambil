import { left, right } from "../either.ts";
import { checkNewName } from "../write/check-new-name.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { Either } from "../either.ts";
import { findNote } from "../repo/find-note.ts";
import { nameKey } from "../repo/index-names.ts";
import type { Note } from "../note/note.ts";
import type { NoteLookup } from "../repo/find-note.ts";

/** The repo's names, and the name the note is to get. */
export interface CheckRenameNameOptions {
  repo: Pick<ConfigurationRepo, "names">;
  newName: string;
}

function holdersOf(lookup: NoteLookup): Note[] {
  if (lookup.kind === "found") return [lookup.note];
  if (lookup.kind === "ambiguous") return lookup.notes;
  return [];
}

function pathsOf(notes: Note[]): string {
  const paths: string[] = [];
  for (const holder of notes) paths.push(holder.path);
  return paths.join(", ");
}

/**
 * Checks that `note` can take `newName` and returns its path after the rename, in the same folder. The first
 * failing check gives its message as `left`; a caller shows it as it is.
 */
export function checkRenameName(
  note: Note,
  options: CheckRenameNameOptions,
): Either<string, string> {
  if (note.kind === "skill") {
    return left(
      `${note.path} is a skill, and a skill takes the name of its folder. Rename the folder instead.`,
    );
  }
  const ownLookup = findNote(options.repo, { name: note.name });
  if (ownLookup.kind !== "found" || ownLookup.note.path !== note.path) {
    const holderPaths = ownLookup.kind === "ambiguous" ? pathsOf(ownLookup.notes) : note.path;
    return left(
      `The name "${note.name}" is used by more than one note: ${holderPaths}. Make the names unique first.`,
    );
  }
  const nameCheck = checkNewName(options.newName);
  if (!nameCheck.ok) return nameCheck;
  if (nameKey(options.newName) === nameKey(note.name)) {
    return left(
      `"${options.newName}" is the name the note has now, apart from case. Pick another name.`,
    );
  }
  const holders = holdersOf(findNote(options.repo, { name: options.newName }));
  if (holders.length > 0) {
    const holderPaths = pathsOf(holders);
    return left(`The name "${options.newName}" is already used by ${holderPaths}.`);
  }
  const folder = note.path.slice(0, note.path.lastIndexOf("/") + 1);
  return right(`${folder}${options.newName}.md`);
}
