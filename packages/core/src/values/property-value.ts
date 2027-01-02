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
import { splitFrontmatter } from "../properties/split-frontmatter.ts";
import { unsafeDiskRepoFiles } from "../repo/load-repo.ts";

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

/** A property that is a link without quotes, with the texts it can stand for and its number of names. */
interface UnquotedLink {
  texts: string[];
  parts: number;
}

/**
 * A property that is a link without quotes: YAML reads `[[name#heading]]` as a list of a list, and
 * splits the link at each comma, so `[[name#price, USD]]` is a list of two names. The comma may have
 * a space after it or not, so a split link has two texts.
 */
function unquotedLink(property: unknown): UnquotedLink | undefined {
  if (!Array.isArray(property) || property.length !== 1) return undefined;
  const [inner] = property;
  if (!Array.isArray(inner) || typeof inner[0] !== "string") return undefined;
  if (inner.some((part) => typeof part === "object")) return undefined;
  if (inner.length === 1) return { texts: [`[[${inner[0]}]]`], parts: 1 };
  const spacedNames = inner.join(", ");
  const tightNames = inner.join(",");
  return { texts: [`[[${spacedNames}]]`, `[[${tightNames}]]`], parts: inner.length };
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

/** The target of a link to a heading, and what it gives. */
interface LinkResult {
  target: WikilinkTarget;
  result: PropertyValue;
}

/** What a text gives when it is one whole link to a heading, or undefined. */
function linkResult(text: string, options: PropertyValueOptions): LinkResult | undefined {
  const target = wholeLinkTarget(text, options);
  if (target === undefined || target.subpath.kind !== "heading") return undefined;
  return { target, result: headingResult(target, options) };
}

/**
 * The value of a property that is one whole link in quotes to a heading of a values note. The check
 * and the `properties` command both call this, so they never disagree.
 */
export function findPropertyValue(property: unknown, options: PropertyValueOptions): PropertyValue {
  const { key } = options;
  if (key === "when-expired") return { kind: "other" };
  const unquoted = unquotedLink(property);
  if (unquoted === undefined) {
    if (typeof property !== "string") return { kind: "other" };
    return linkResult(property.trim(), options)?.result ?? { kind: "other" };
  }
  const found: Array<{ text: string; link: LinkResult }> = [];
  for (const text of unquoted.texts) {
    const link = linkResult(text, options);
    if (link !== undefined) found.push({ text, link });
  }
  // A split text that has a value wins over the other one. When both have one, the note's spelling wins.
  const valued = found.filter((candidate) => candidate.link.result.kind === "value");
  let chosen = valued[0] ?? found[0];
  if (valued.length === 2) {
    const written = writtenSpelling(unquoted.texts, options);
    chosen = valued.find((candidate) => candidate.text === written) ?? valued[0];
  }
  const link = chosen?.link;
  if (link === undefined) return { kind: "other" };
  // A split link is a link only when its heading has a value; a single name also warns on a problem.
  const isSingleName = unquoted.parts === 1;
  const warns = link.result.kind === "value" || (isSingleName && link.result.kind === "problem");
  if (!warns) return { kind: "other" };
  const linkText = link.target.text;
  const quoteHint = `\`${key}\` must be text; put a link in quotes: "[[${linkText}]]"`;
  if (link.result.kind === "problem") {
    // A single name that leads nowhere also says why, as the quoted form does.
    const reasonPrefix = escapeControls(`\`${key}\`: `);
    const reason = link.result.message.slice(reasonPrefix.length);
    return { kind: "problem", message: escapeControls(`${quoteHint}; ${reason}`) };
  }
  return { kind: "problem", message: escapeControls(quoteHint) };
}

/**
 * The text of a split link that the note's frontmatter has, with the spaced text first when neither
 * or both are there. YAML drops the space, so the file is read to tell the two apart.
 */
function writtenSpelling(texts: string[], options: PropertyValueOptions): string {
  const { repo, note, key } = options;
  const files = repo.files ?? unsafeDiskRepoFiles;
  const text = files.io.readText(`${repo.root}/${note.path}`);
  const frontmatter = text.ok ? (splitFrontmatter(text.value).frontmatter ?? "") : "";
  // Only this key's line counts: another key may hold the other spelling.
  const keyLine = frontmatter.split("\n").find((line) => line.startsWith(`${key}:`)) ?? "";
  const [spaced] = texts;
  return texts.find((candidate) => keyLine.includes(candidate)) ?? spaced ?? "";
}
