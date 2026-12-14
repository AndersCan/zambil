import { checkWidgets } from "@zambil/core/check-widgets";
import { join } from "node:path";
import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";
import { readFileSync } from "node:fs";

/** The repo root that note paths are relative to, and how to read a note file. */
export interface CheckNoteWidgetsOptions {
  root: string;
  /** Reads a note file. Defaults to the real disk. */
  readText?: (path: string) => Either<unknown, string>;
}

/** Reads a note file from the real disk, returning the error as a value. */
function unsafeReadNote(path: string): Either<unknown, string> {
  try {
    return right(readFileSync(path, "utf8"));
  } catch (error: unknown) {
    return left(error);
  }
}

/** The problems of the widget blocks in every note, such as a `zambil-questions` block that does not parse. */
export function checkNoteWidgets(notes: Note[], options: CheckNoteWidgetsOptions): NoteProblem[] {
  const readText = options.readText ?? unsafeReadNote;
  const problems: NoteProblem[] = [];
  for (const note of notes) {
    // The loader already reports a note that cannot be read, so a failed read is skipped here.
    const read = readText(join(options.root, note.path));
    if (read.ok) problems.push(...checkWidgets(read.value, { path: note.path }));
  }
  return problems;
}
