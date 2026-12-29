import type { Either } from "../either.ts";
import { left, right } from "../either.ts";
import { describeError } from "../describe-error.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { Note } from "../note/note.ts";
import { expiredPhrase } from "../render/describe-expiry.ts";
import { findTarget } from "../render/find-target.ts";
import { parseTargetInRepo } from "../render/parse-wikilink-target.ts";
import { filesOf } from "../repo/load-repo.ts";
import { parseFrontmatter } from "../properties/parse-frontmatter.ts";
import { splitFrontmatter } from "../properties/split-frontmatter.ts";
import type { ValueLines } from "../values/find-value.ts";
import { findPropertyValue } from "../values/property-value.ts";

/** The note to print, by name, and the clock that decides whether it is expired. */
export interface NotePropertiesOptions {
  name: string;
  now: Date;
}

/** The note's properties as its file has them now, or the reason it cannot be read. */
function readProperties(
  note: Note,
  repo: Pick<ConfigurationRepo, "files" | "root">,
): Either<string[], Record<string, unknown>> {
  const text = filesOf(repo).io.readText(`${repo.root}/${note.path}`);
  if (!text.ok) return left([`${note.path}: ${describeError(text.error)}`]);
  const { frontmatter } = splitFrontmatter(text.value);
  if (frontmatter === undefined) return right({});
  const parsed = parseFrontmatter(frontmatter);
  if (!parsed.ok) return left([`${note.path}: ${parsed.error}`]);
  return right(parsed.value);
}

/**
 * The properties of a note, with each value link replaced by its value. A link that leads nowhere, an
 * expired note, or a name that no note has gives the reason as the only line of the failure.
 */
export function noteProperties(
  repo: Pick<ConfigurationRepo, "files" | "names" | "root" | "notes">,
  options: NotePropertiesOptions,
): Either<string[], Record<string, unknown>> {
  const { name, now } = options;
  const target = parseTargetInRepo(name, repo);
  const found = findTarget(target, { repo, now, expired: "warn", suggest: "closest" });
  if (found.kind === "unresolved") return left([found.reason]);
  if (found.kind === "expired") {
    return left([`[[[${found.note.name}]] ${expiredPhrase(found.note)}]`]);
  }
  const { note } = found;
  const read = readProperties(note, repo);
  if (!read.ok) return read;
  const cache: ValueLines = new Map();
  const problems: string[] = [];
  const entries: [string, unknown][] = [];
  for (const [key, property] of Object.entries(read.value)) {
    const result = findPropertyValue(property, { key, note, repo, now, cache });
    if (result.kind === "problem") problems.push(`${note.path}: ${result.message}`);
    else entries.push([key, result.kind === "value" ? result.text : property]);
  }
  if (problems.length > 0) return left(problems);
  return right(Object.fromEntries(entries));
}
