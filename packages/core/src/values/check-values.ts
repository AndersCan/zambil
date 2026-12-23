import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { Note } from "../note/note.ts";
import type { NoteProblem } from "../note/note-problem.ts";
import type { MarkdownLine } from "../render/scan-lines.ts";
import type { ValueLines } from "./find-value.ts";
import { findValue } from "./find-value.ts";
import { inNote, linksInLine } from "../links/links-in-line.ts";
import { isValuesNote } from "./is-values-note.ts";
import { nameKey } from "../repo/index-names.ts";
import { removeBlockId } from "../render/select-section.ts";
import { scanLines } from "../render/scan-lines.ts";
import { valuesNoteProblems } from "./select-value.ts";

/** The text of the note after its frontmatter, and the repo, clock and read lines to resolve its links in. */
export interface CheckValuesOptions {
  content: string;
  repo: Pick<ConfigurationRepo, "files" | "names" | "root" | "notes">;
  now: Date;
  cache: ValueLines;
}

interface LinkProblemsOptions {
  note: Note;
  lines: MarkdownLine[];
  check: CheckValuesOptions;
}

/** Escapes each control character (U+0000-U+001F, U+007F) as JSON.stringify does, so a message stays one line. */
function escapeControls(text: string): string {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f ? JSON.stringify(char).slice(1, -1) : char;
  }).join("");
}

/** Warnings for the links in the lines that point to a missing key; each target is reported once. */
function linkProblems(options: LinkProblemsOptions): NoteProblem[] {
  const { note, lines, check } = options;
  const problems: NoteProblem[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.kind === "code") continue;
    const links = linksInLine(removeBlockId(line.text), {
      notePath: note.path,
      repo: check.repo,
      comments: line.comments,
    });
    for (const link of links) {
      if (link.kind === "embed") continue;
      const target = inNote(link.target, { note });
      const key = nameKey(target.text);
      if (seen.has(key)) continue;
      seen.add(key);
      const lookup = findValue(target, { repo: check.repo, now: check.now, cache: check.cache });
      if (lookup.kind !== "missing") continue;
      problems.push({
        severity: "warning",
        path: note.path,
        message: escapeControls(`[[${target.text}]] points to no value: ${lookup.reason}`),
      });
    }
  }
  return problems;
}

/**
 * The value problems of one note: on a values note, its key errors first; then the warnings for links
 * to missing keys, in order of first occurrence. Links are read from the note's lines, not from the
 * linked file's content. Control characters in a warning's message are escaped, so a link target cannot
 * add a line to the output.
 */
export function checkValues(note: Note, options: CheckValuesOptions): NoteProblem[] {
  const lines = scanLines(options.content);
  const keyProblems: NoteProblem[] = isValuesNote(note)
    ? valuesNoteProblems(lines).map((message) => ({ severity: "error", path: note.path, message }))
    : [];
  return [...keyProblems, ...linkProblems({ note, lines, check: options })];
}
