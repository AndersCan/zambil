import { checkValues } from "@zambil/core/check-values";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { NoteProblem } from "@zambil/core/note-problem";
import { readNoteContent } from "@zambil/core/read-note-content";
import type { ValueLines } from "@zambil/core/find-value";

/** The clock that decides which notes are expired. */
export interface CheckNoteValuesOptions {
  now: Date;
}

/** The value problems of every note: bad keys in values notes, and links to keys that do not exist. */
export function checkNoteValues(
  repo: ConfigurationRepo,
  options: CheckNoteValuesOptions,
): NoteProblem[] {
  const cache: ValueLines = new Map();
  const problems: NoteProblem[] = [];
  for (const note of repo.notes) {
    // The loader already reports a note that cannot be read, so a failed read is skipped here.
    const content = readNoteContent(note, { root: repo.root, files: repo.files });
    if (!content.ok) continue;
    const { now } = options;
    problems.push(...checkValues(note, { content: content.value, repo, now, cache }));
  }
  return problems;
}
