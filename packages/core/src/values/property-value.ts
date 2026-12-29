import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { Note } from "../note/note.ts";
import type { WikilinkTarget } from "../render/parse-wikilink-target.ts";
import { escapeControls } from "./escape-controls.ts";
import { expiredPhrase } from "../render/describe-expiry.ts";
import { findTarget } from "../render/find-target.ts";
import type { FindValueOptions } from "./find-value.ts";
import { findValue } from "./find-value.ts";
import { inNote, linksInLine } from "../links/links-in-line.ts";
import { isAttachmentName } from "../links/attachment-name.ts";
import { isValuesNote } from "./is-values-note.ts";
import { parseTargetInRepo } from "../render/parse-wikilink-target.ts";
import { resolveNote } from "../expiry/resolve-note.ts";

/**
 * What a property gives. `value`: the text to put in its place. `problem`: a value link that leads
 * nowhere, or has no quotes, with the message to show. `other`: not a value link.
 */
export type PropertyValue =
  | { kind: "value"; text: string }
  | { kind: "problem"; message: string }
  | { kind: "other" };

/** The property's key and note, and the repo, clock and cache that its links are resolved with. */
export interface PropertyValueOptions extends FindValueOptions {
  repo: Pick<ConfigurationRepo, "files" | "names" | "root" | "notes">;
  note: Note;
  key: string;
}

/** The key of the property, and why its link gives no value. */
interface ProblemOptions {
  key: string;
  reason: string;
}

/**
 * A property that is a link without quotes: YAML reads `[[name#heading]]` as a list of a list, and
 * splits the link at each comma, so `[[name#price, USD]]` is a list of two names. `parts` counts them.
 */
function unquotedLink(property: unknown): { text: string; parts: number } | undefined {
  if (!Array.isArray(property) || property.length !== 1) return undefined;
  const [inner] = property;
  if (!Array.isArray(inner) || inner.length === 0) return undefined;
  if (!inner.every((part) => typeof part === "string")) return undefined;
  const names = inner.join(", ");
  return { text: `[[${names}]]`, parts: inner.length };
}

/** The target of the one link that takes the whole text, or undefined. */
function wholeLinkTarget(text: string, options: PropertyValueOptions): WikilinkTarget | undefined {
  const { repo, note } = options;
  const [link] = linksInLine(text, { notePath: note.path, repo });
  if (link === undefined || link.kind !== "link") return undefined;
  const spansWholeText = link.start === 0 && link.end === text.length;
  if (!spansWholeText) return undefined;
  const target = inNote(link.target, { note });
  return parseTargetInRepo(target.text, repo);
}

function problem(options: ProblemOptions): PropertyValue {
  const { key, reason } = options;
  return { kind: "problem", message: escapeControls(`\`${key}\`: ${reason}`) };
}

/** What a link to a note that is expired, missing or ambiguous gives, when it leads nowhere. */
function unresolvedResult(target: WikilinkTarget, options: PropertyValueOptions): PropertyValue {
  const { key, repo, now } = options;
  const resolution = resolveNote(repo, { name: target.name, now });
  if (resolution.kind === "expired") {
    if (!isValuesNote(resolution.note)) return { kind: "other" };
    const reason = `[[${resolution.note.name}]] ${expiredPhrase(resolution.note)}`;
    return problem({ key, reason: `[[${target.text}]] points to no value: ${reason}` });
  }
  const isUnresolved = resolution.kind === "missing" || resolution.kind === "ambiguous";
  const isFile = isAttachmentName(target.name);
  const needsReason = isUnresolved && !isFile;
  if (!needsReason) return { kind: "other" };
  const found = findTarget(target, { repo, now, expired: "warn", suggest: "closest" });
  if (found.kind !== "unresolved") return { kind: "other" };
  return problem({ key, reason: `[[${target.text}]] points to no value: ${found.reason}` });
}

/** What a link to a heading gives: its value, the reason it has none, or other. */
function headingResult(target: WikilinkTarget, options: PropertyValueOptions): PropertyValue {
  const { key, repo, now, cache } = options;
  const lookup = findValue(target, { repo, now, cache });
  if (lookup.kind === "value") return { kind: "value", text: lookup.text };
  if (lookup.kind === "invalid" || lookup.kind === "missing") {
    return problem({ key, reason: `[[${target.text}]] points to no value: ${lookup.reason}` });
  }
  return unresolvedResult(target, options);
}

/**
 * The value of a property that is one whole link in quotes to a heading of a values note. The check
 * and the `properties` command both call this, so they never disagree.
 */
export function findPropertyValue(property: unknown, options: PropertyValueOptions): PropertyValue {
  const { key } = options;
  if (key === "when-expired") return { kind: "other" };
  const unquoted = unquotedLink(property);
  const text = unquoted?.text ?? (typeof property === "string" ? property.trim() : undefined);
  if (text === undefined) return { kind: "other" };
  const target = wholeLinkTarget(text, options);
  if (target === undefined || target.subpath.kind !== "heading") return { kind: "other" };
  const result = headingResult(target, options);
  if (unquoted === undefined) return result;
  // A split link is a link only when its heading has a value; a single name also warns on a problem.
  const isSingleName = unquoted.parts === 1;
  const warns = result.kind === "value" || (isSingleName && result.kind === "problem");
  if (!warns) return { kind: "other" };
  const message = `\`${key}\` must be text; put a link in quotes: "[[${target.text}]]"`;
  return { kind: "problem", message: escapeControls(message) };
}
