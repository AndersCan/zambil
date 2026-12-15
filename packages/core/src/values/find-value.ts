import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { MarkdownLine } from "../render/scan-lines.ts";
import type { WikilinkTarget } from "../render/parse-wikilink-target.ts";
import type { Note } from "../note/note.ts";
import { isNever } from "../is-never.ts";
import { isValuesNote } from "./is-values-note.ts";
import { missingSection } from "../render/find-target.ts";
import { readNoteContent } from "../render/read-note-content.ts";
import { resolveNote } from "../expiry/resolve-note.ts";
import { scanLines } from "../render/scan-lines.ts";
import { selectValue } from "./select-value.ts";

/** The lines of each values note read so far in one rendering or check, by the note's `path`. */
export type ValueLines = Map<string, MarkdownLine[]>;

/** The repo and the clock to resolve a link in, and the lines already read. */
export interface FindValueOptions {
  repo: Pick<ConfigurationRepo, "files" | "names" | "root">;
  now: Date;
  cache: ValueLines;
}

/**
 * What a link to a values note brings in. `value`: the text to show in place of the link. `invalid`
 * and `missing`: the link points to a values note's heading, but gets no value, with the reason to show.
 * `other`: not a value link, so the link stays a link.
 */
export type ValueLookup =
  | { kind: "value"; text: string }
  | { kind: "invalid"; reason: string }
  | { kind: "missing"; reason: string }
  | { kind: "other" };

/** Reads a values note's lines through the cache; undefined when the file cannot be read. */
function cachedLines(note: Note, options: FindValueOptions): MarkdownLine[] | undefined {
  const cached = options.cache.get(note.path);
  if (cached !== undefined) return cached;
  const content = readNoteContent(note, { root: options.repo.root, files: options.repo.files });
  if (!content.ok) return undefined;
  const lines = scanLines(content.value);
  options.cache.set(note.path, lines);
  return lines;
}

/**
 * The value a heading link gives, from a values note only. Other links, and a link whose note is missing,
 * ambiguous, expired or unreadable, give `other`, so the caller leaves the link as it is. Values are read
 * through `options.cache`, so pass one cache per rendering or check.
 */
export function findValue(target: WikilinkTarget, options: FindValueOptions): ValueLookup {
  if (target.subpath.kind !== "heading") return { kind: "other" };
  const resolution = resolveNote(options.repo, { name: target.name, now: options.now });
  if (resolution.kind !== "found") return { kind: "other" };
  const { note } = resolution;
  if (!isValuesNote(note)) return { kind: "other" };
  const lines = cachedLines(note, options);
  if (lines === undefined) return { kind: "other" };
  const selection = selectValue(lines, target.subpath);
  switch (selection.kind) {
    case "value":
      return { kind: "value", text: selection.text };
    case "invalid":
      return { kind: "invalid", reason: selection.reason };
    case "missing":
      return { kind: "missing", reason: missingSection(note, target) };
    case "other":
      return { kind: "other" };
    default:
      return isNever(selection);
  }
}
