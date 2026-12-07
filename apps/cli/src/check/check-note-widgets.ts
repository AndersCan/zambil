import { checkWidgets } from "@zambil/core/check-widgets";
import { join } from "node:path";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";
import { readFileSync } from "node:fs";

/** The repo root that note paths are relative to. */
export interface CheckNoteWidgetsOptions {
  root: string;
}

function readNote(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    // The loader already reports a note that cannot be read.
    return undefined;
  }
}

/** The problems of the widget blocks in every note, such as a `zambil-questions` block that does not parse. */
export function checkNoteWidgets(notes: Note[], options: CheckNoteWidgetsOptions): NoteProblem[] {
  const problems: NoteProblem[] = [];
  for (const note of notes) {
    const content = readNote(join(options.root, note.path));
    if (content !== undefined) problems.push(...checkWidgets(content, { path: note.path }));
  }
  return problems;
}
