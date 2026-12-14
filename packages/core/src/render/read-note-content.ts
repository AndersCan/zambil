import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import type { Note } from "../note/note.ts";
import type { RepoFiles } from "../repo/repo-file-access.ts";
import { unsafeDiskRepoFiles } from "../repo/load-repo.ts";
import { splitFrontmatter } from "../properties/split-frontmatter.ts";

/** The absolute root of the repo that the note is in. */
export interface ReadNoteContentOptions {
  root: string;
  /** Where the note is read from. Defaults to the real disk. */
  files?: RepoFiles | undefined;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Reads the text of a note after its frontmatter, from the file as it is now. A repo loads without
 * the text of its notes, so that a hook reads only the notes that it shows.
 */
export function readNoteContent(
  note: Note,
  options: ReadNoteContentOptions,
): Either<string, string> {
  const files = options.files ?? unsafeDiskRepoFiles;
  const text = files.io.readText(`${options.root}/${note.path}`);
  if (!text.ok) return left(`zambil cannot read ${note.path}: ${describeError(text.error)}`);
  return right(splitFrontmatter(text.value).content);
}
