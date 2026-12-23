import { codeSpans, isInSpan } from "../properties/code-spans.ts";
import type { CodeSpan } from "../properties/code-spans.ts";
import { join, posix } from "node:path";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { filesOf } from "../repo/load-repo.ts";
import { parseWikilinkTarget } from "./parse-wikilink-target.ts";
import type { Wikilink } from "./find-wikilinks.ts";
import type { WikilinkTarget } from "./parse-wikilink-target.ts";

/** The start of a `[text](` link, or of an `![text](` embed. Its destination is read by `parseDestination`. */
const linkHeadPattern = /(?<bang>!?)\[(?<text>[^\]\n]{0,500})\]\(/g;
/** The optional title and the closing parenthesis that end a link. */
const linkTailPattern = /(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)/y;
/**
 * A line that is a link reference definition, such as `[a]: ./runbook.pdf "Title"`. Text after the destination
 * that is not a title makes the line a paragraph, and `[^a]:` starts a footnote. It can stand in a list or a quote.
 */
const definitionPattern =
  /^(?:[ \t>]|[-+*][ \t]|\d{1,9}[.)][ \t])*\[(?!\^|[ \t]*\])(?:\\.|[^[\]\\]){1,999}\]:[ \t]*(?<dest><[^<>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^()]*\)))?[ \t]*$/;
const schemePattern = /^[a-z][a-z0-9+.-]*:/i;

/** The repo that the links resolve in, and the path of the note that holds them. */
export interface MarkdownLinkOptions {
  notePath: string;
  repo: Pick<ConfigurationRepo, "files" | "root" | "notes">;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Removes the backslash of each escaped ASCII punctuation character, as CommonMark does in a destination, and
 * percent-decodes the rest in the same pass, so that an escaped `%` stays a literal `%`.
 */
function unescapeAndDecode(text: string): string {
  return text.replace(
    /\\([!-/:-@[-`{-~])|((?:%[0-9a-fA-F]{2})+)/g,
    (_match, escaped: string | undefined, encoded: string | undefined) =>
      escaped ?? decode(encoded ?? ""),
  );
}

/** A folder that Obsidian and zambil skip, such as `.trash` or `node_modules`, holds no note. */
function isSkippedPlace(path: string): boolean {
  return path.split("/").some((part) => part.startsWith(".") || part === "node_modules");
}

/** A file in a skill folder, other than its `SKILL.md`, is part of the skill, not a note. */
function isInSkillFolder(path: string, options: MarkdownLinkOptions): boolean {
  return options.repo.notes.some((note) => {
    if (note.kind !== "skill" || note.path === path) return false;
    const dir = posix.dirname(note.path);
    const folder = `${dir}/`;
    return path.startsWith(folder);
  });
}

/** The name that a link to a file with no note gives: its filename, or for a `SKILL.md` its folder. */
function nameOfPath(path: string): string {
  const base = posix.basename(path);
  return base === "SKILL.md" ? posix.basename(posix.dirname(path)) : base.slice(0, -".md".length);
}

/** The index of the first `#` that no backslash escapes, or `-1` when there is none. */
export function indexOfFragment(text: string): number {
  for (const match of text.matchAll(/\\[\s\S]|#/g)) {
    if (match[0] === "#") return match.index;
  }
  return -1;
}

/** The parts of a destination that is a relative path, before and after its `#`, as written. */
interface RelativeDestination {
  path: string;
  fragment: string;
}

/** The relative path of a destination, or `undefined` for a URL, an absolute path, a home path, a query or a fragment alone. */
function relativeDestination(dest: string): RelativeDestination | undefined {
  const inner = dest.startsWith("<") && dest.endsWith(">") ? dest.slice(1, -1) : dest;
  const hash = indexOfFragment(inner);
  const path = hash === -1 ? inner : inner.slice(0, hash);
  const startsElsewhere = schemePattern.test(path) || /^(?:\/|\?|~\/)/.test(path);
  if (path === "" || startsElsewhere) return undefined;
  return { path, fragment: hash === -1 ? "" : inner.slice(hash + 1) };
}

/**
 * The note that a local Markdown destination points to, as a link target, or `undefined` when it is not a
 * link to a note. Only a relative path that ends in `.md` counts. A path that is a note resolves to that
 * note. A path that is not a note file, such as `reference.md` in a skill, gives nothing, and zambil
 * never reads it. A path with no note at all resolves by its name, as an Obsidian link does.
 */
function targetOf(dest: string, options: MarkdownLinkOptions): WikilinkTarget | undefined {
  const relative = relativeDestination(dest);
  if (relative === undefined) return undefined;
  const path = unescapeAndDecode(relative.path);
  const fragment = decode(relative.fragment);
  if (!path.toLowerCase().endsWith(".md")) return undefined;
  const candidate = posix.normalize(posix.join(posix.dirname(options.notePath), path));
  if (candidate === ".." || candidate.startsWith("../")) return undefined;
  const lowered = candidate.toLowerCase();
  const note =
    options.repo.notes.find((known) => known.path === candidate) ??
    options.repo.notes.find((known) => known.path.toLowerCase() === lowered);
  if (note === undefined) {
    if (isSkippedPlace(candidate) || isInSkillFolder(candidate, options)) return undefined;
    if (filesOf(options.repo).isFile(join(options.repo.root, candidate))) return undefined;
  }
  const name = note?.name ?? nameOfPath(candidate);
  const sub = parseWikilinkTarget(fragment === "" ? "" : `#${fragment}`);
  return { text: `${name}${sub.text}`, name, subpath: sub.subpath };
}

/** The index of the character to test. */
interface IsEscapedOptions {
  at: number;
}

/** Whether an odd run of backslashes comes right before `at`, so the character there is escaped. */
function isEscaped(text: string, options: IsEscapedOptions): boolean {
  const { at } = options;
  let start = at;
  while (text.charAt(start - 1) === "\\") start--;
  return (at - start) % 2 === 1;
}

/**
 * Lookup tables for one line, built in a single pass so that each link head is read in constant time.
 * `balance[i]` is the count of `(` minus `)` in `text[0..i)`. `dropBelow[i]` is the first `j > i` where
 * `balance[j] < balance[i]`, or `n + 1`. `hardStop[i]` is the first index `>= i` of whitespace, `<` or `>`,
 * or `n`. `angleEnd[i]` is the first index `>= i` of an unescaped `<` or `>`, or of a newline, or `n`.
 */
interface DestinationIndex {
  balance: Int32Array;
  dropBelow: Int32Array;
  hardStop: Int32Array;
  angleEnd: Int32Array;
}

function indexDestinations(text: string): DestinationIndex {
  const length = text.length;
  const balance = new Int32Array(length + 1);
  const hardStop = new Int32Array(length + 1);
  const angleEnd = new Int32Array(length + 1);
  const dropBelow = new Int32Array(length + 1);
  const stack = new Int32Array(length + 1);
  hardStop[length] = length;
  angleEnd[length] = length;
  for (let at = 0; at < length; at++) {
    const char = text.charAt(at);
    const step = char === "(" ? 1 : char === ")" ? -1 : 0;
    balance[at + 1] = (balance[at] ?? 0) + step;
  }
  for (let at = length - 1; at >= 0; at--) {
    const char = text.charAt(at);
    hardStop[at] = /[\s<>]/.test(char) ? at : (hardStop[at + 1] ?? 0);
    const stopsAngle =
      char === "\n" || ((char === ">" || char === "<") && !isEscaped(text, { at }));
    angleEnd[at] = stopsAngle ? at : (angleEnd[at + 1] ?? 0);
  }
  let depth = 0;
  for (let at = length; at >= 0; at--) {
    while (depth > 0 && (balance[stack[depth - 1] ?? 0] ?? 0) >= (balance[at] ?? 0)) depth--;
    dropBelow[at] = depth === 0 ? length + 1 : (stack[depth - 1] ?? 0);
    stack[depth] = at;
    depth++;
  }
  return { balance, dropBelow, hardStop, angleEnd };
}

interface BareDestinationEndOptions {
  from: number;
}

/**
 * The end of a bare destination that starts at `from`, or -1 when there is none. Parentheses must balance, at
 * any depth, and the destination ends before whitespace, an angle bracket, or the `)` that closes the link.
 */
function bareDestinationEnd(index: DestinationIndex, options: BareDestinationEndOptions): number {
  const { from } = options;
  const { balance, dropBelow, hardStop } = index;
  const hard = hardStop[from] ?? 0;
  const drop = dropBelow[from] ?? 0;
  // The first unmatched `)` sits just before `drop`, where the balance first falls below its start.
  if (drop - 1 < hard) return drop - 1 > from ? drop - 1 : -1;
  if (hard <= from || (balance[hard] ?? 0) !== (balance[from] ?? 0)) return -1;
  return hard;
}

interface ParseDestinationOptions {
  index: DestinationIndex;
  from: number;
}

/** The destination that starts at `from`, with the index just past the whole link, or `undefined` if no link. */
function parseDestination(
  text: string,
  options: ParseDestinationOptions,
): { dest: string; end: number } | undefined {
  const { index } = options;
  let from = options.from;
  while (text.charAt(from) === " " || text.charAt(from) === "\t") from++;
  let destEnd: number;
  const angleStop = text.charAt(from) === "<" ? (index.angleEnd[from + 1] ?? 0) : -1;
  if (angleStop !== -1 && text.charAt(angleStop) === ">") {
    destEnd = angleStop + 1;
  } else {
    destEnd = bareDestinationEnd(index, { from });
  }
  if (destEnd === -1) return undefined;
  linkTailPattern.lastIndex = destEnd;
  const tail = linkTailPattern.exec(text);
  if (tail === null) return undefined;
  return { dest: text.slice(from, destEnd), end: destEnd + tail[0].length };
}

/** A Markdown link or embed in a line, with its destination as written. */
interface WrittenLink {
  kind: Wikilink["kind"];
  start: number;
  end: number;
  dest: string;
}

/** The Markdown links in one line of text, wherever they point. A link in an inline code span is plain text. */
function writtenLinks(text: string): WrittenLink[] {
  if (!text.includes("](")) return [];
  const spans = codeSpans(text);
  const index = indexDestinations(text);
  const links: WrittenLink[] = [];
  const head = new RegExp(linkHeadPattern.source, "g");
  for (let match = head.exec(text); match !== null; match = head.exec(text)) {
    const start = match.index;
    const parsed = parseDestination(text, { index, from: start + match[0].length });
    if (parsed === undefined) {
      head.lastIndex = start + 1;
      continue;
    }
    head.lastIndex = parsed.end;
    // A code span that opens in the label and closes after the `](` is code, so there is no link.
    const labelEnd = start + match[0].length - 2;
    if (isInSpan(spans, start) || isInSpan(spans, labelEnd)) continue;
    const kind = match.groups?.bang === "!" ? "embed" : "link";
    links.push({ kind, start, end: parsed.end, dest: parsed.dest });
  }
  return links;
}

/**
 * Finds the Markdown links to notes in one line of text, as links and embeds of the same kind as
 * `[[name]]`. A link in an inline code span is plain text. Links with a scheme, other file types and
 * files that are not notes are left out.
 */
export function findMarkdownLinks(text: string, options: MarkdownLinkOptions): Wikilink[] {
  const links: Wikilink[] = [];
  for (const { kind, start, end, dest } of writtenLinks(text)) {
    const target = targetOf(dest, options);
    if (target === undefined) continue;
    links.push({ kind, raw: text.slice(start, end), start, end, target });
  }
  return links;
}

/** The comments of the line, whose links are text. */
interface HasFileLinkOptions extends MarkdownLinkOptions {
  comments?: CodeSpan[] | undefined;
}

/**
 * Tells whether a line of text has a Markdown link or image to a file by its relative path, such as
 * `[runbook](./runbook.pdf)`, or the definition of one, such as `[a]: ./runbook.pdf`. A link to a note, a URL,
 * an absolute path and an anchor are not one.
 */
export function hasFileLink(text: string, options: HasFileLinkOptions): boolean {
  const comments = options.comments ?? [];
  const dests: string[] = [];
  for (const { start, dest } of writtenLinks(text)) {
    if (!isEscaped(text, { at: start }) && !isInSpan(comments, start)) dests.push(dest);
  }
  const defined = definitionPattern.exec(text)?.groups?.dest;
  if (defined !== undefined && !isInSpan(comments, text.indexOf("["))) dests.push(defined);
  return dests.some(
    (dest) => relativeDestination(dest) !== undefined && targetOf(dest, options) === undefined,
  );
}
