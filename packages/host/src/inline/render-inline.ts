import { escapeHtml } from "./escape-html.ts";
import type { LinkResolver } from "../blocks/block.ts";
import { renderEmphasis } from "./render-emphasis.ts";
import { renderMarkdownLink } from "./render-markdown-link.ts";
import { renderWikilink } from "./render-wikilink.ts";

/** How note names become addresses. */
interface RenderInlineOptions {
  links: LinkResolver;
}

/**
 * HTML for one block's raw Markdown text. Text no construct claims is escaped and emphasised in runs
 * that stop at each construct and newline; an unclosed construct stays text. A `$` before a digit
 * never closes math (`$5-$10` is text). A tag starts the text or follows whitespace. A link url ends
 * at the `)` that balances its parentheses.
 */
export function renderInline(text: string, options: RenderInlineOptions): string {
  const memo = indexText(text);
  let html = "";
  let plain = "";
  let index = 0;
  while (index !== text.length) {
    const construct = matchConstruct({ text, index, links: options.links, memo });
    if (construct === undefined) {
      const width = text.charAt(index) === "`" ? runLength(text, { index, character: "`" }) : 1;
      plain += text.slice(index, index + width);
      index += width;
    } else {
      html += renderPlain(plain) + construct.html;
      plain = "";
      index = construct.end;
    }
  }
  return html + renderPlain(plain);
}

interface ScanPosition {
  text: string;
  index: number;
  links: LinkResolver;
  memo: TextIndex;
}

/**
 * What one renderInline call learns about its whole text, computed once in a linear pass so that no
 * construct rescans the rest of the text. `nextCloser[i]` is the first index at or after `i` of a `$`
 * that closes math, or -1. `nextBelow[i]` is the first index `j > i` where the parenthesis balance
 * counted from `i` drops below zero, or -1; the `)` before it closes the url that starts at `i`.
 * `nextBracket[i]` and `nextDoubleBracket[i]` are the first `]` and `]]` at or after `i`, or -1.
 */
interface TextIndex {
  nextCloser: Int32Array;
  nextBelow: Int32Array;
  nextBracket: Int32Array;
  nextDoubleBracket: Int32Array;
}

interface Construct {
  end: number;
  html: string;
}

const TAG_NAME = /^[\p{L}0-9_/-]+/u;
const ALL_DIGITS = /^[0-9]+$/;
const DIGIT = /^[0-9]$/;
const WHITESPACE = /^\s$/;

function indexText(text: string): TextIndex {
  const length = text.length;
  const nextCloser = new Int32Array(length + 1).fill(-1);
  for (let cursor = length - 1; cursor >= 0; cursor--) {
    nextCloser[cursor] = isMathCloser({ text, index: cursor })
      ? cursor
      : (nextCloser[cursor + 1] ?? -1);
  }
  const balance = new Int32Array(length + 1);
  for (let cursor = 0; cursor < length; cursor++) {
    const character = text.charAt(cursor);
    const step = character === "(" ? 1 : character === ")" ? -1 : 0;
    balance[cursor + 1] = (balance[cursor] ?? 0) + step;
  }
  const nextBracket = new Int32Array(length + 1).fill(-1);
  const nextDoubleBracket = new Int32Array(length + 1).fill(-1);
  for (let cursor = length - 1; cursor >= 0; cursor--) {
    nextBracket[cursor] = text.charAt(cursor) === "]" ? cursor : (nextBracket[cursor + 1] ?? -1);
    nextDoubleBracket[cursor] = text.startsWith("]]", cursor)
      ? cursor
      : (nextDoubleBracket[cursor + 1] ?? -1);
  }
  return { nextCloser, nextBelow: nextLower(balance), nextBracket, nextDoubleBracket };
}

function isMathCloser(place: Pick<ScanPosition, "text" | "index">): boolean {
  const { text, index } = place;
  if (text.charAt(index) !== "$") {
    return false;
  }
  const before = text.charAt(index - 1);
  const after = text.charAt(index + 1);
  const isBlockedCloser = before === " " || before === "$";
  const isBlockedAfter = after === "$" || DIGIT.test(after);
  return !isBlockedCloser && !isBlockedAfter;
}

/** For each index, the first later index with a smaller balance, or -1. One pass with a stack of the candidates. */
function nextLower(balances: Int32Array): Int32Array {
  const next = new Int32Array(balances.length).fill(-1);
  const candidates: number[] = [];
  for (let index = balances.length - 1; index >= 0; index--) {
    const balance = balances[index] ?? 0;
    while (candidates.length > 0 && (balances[candidates.at(-1) ?? 0] ?? 0) >= balance) {
      candidates.pop();
    }
    next[index] = candidates.at(-1) ?? -1;
    candidates.push(index);
  }
  return next;
}

function renderPlain(raw: string): string {
  return raw === "" ? "" : renderEmphasis(escapeHtml(raw));
}

interface RunLengthOptions {
  index: number;
  character: string;
}

function runLength(text: string, options: RunLengthOptions): number {
  const { index, character } = options;
  let end = index;
  while (text.charAt(end) === character) {
    end += 1;
  }
  return end - index;
}

function matchConstruct(scan: ScanPosition): Construct | undefined {
  return (
    matchCode(scan) ??
    matchMath(scan) ??
    matchWikilink(scan) ??
    matchMarkdownLink(scan) ??
    matchTag(scan) ??
    matchNewline(scan)
  );
}

function matchCode(scan: ScanPosition): Construct | undefined {
  const { text, index } = scan;
  if (text.charAt(index) !== "`") {
    return undefined;
  }
  const width = runLength(text, { index, character: "`" });
  const contentStart = index + width;
  let cursor = text.indexOf("`", contentStart);
  while (cursor !== -1) {
    const closeWidth = runLength(text, { index: cursor, character: "`" });
    if (closeWidth === width) {
      const content = escapeHtml(text.slice(contentStart, cursor));
      return { end: cursor + closeWidth, html: `<code>${content}</code>` };
    }
    cursor = text.indexOf("`", cursor + closeWidth);
  }
  return undefined;
}

function matchMath(scan: ScanPosition): Construct | undefined {
  const { text, index } = scan;
  const isDollar = text.charAt(index) === "$";
  const isDoubled = text.charAt(index + 1) === "$" || text.charAt(index - 1) === "$";
  if (!isDollar || isDoubled) {
    return undefined;
  }
  const contentStart = index + 1;
  if (text.charAt(contentStart) === " ") {
    return undefined;
  }
  const from = contentStart + 1;
  const cursor = from < text.length ? (scan.memo.nextCloser[from] ?? -1) : -1;
  if (cursor === -1) {
    return undefined;
  }
  const content = escapeHtml(text.slice(contentStart, cursor));
  return { end: cursor + 1, html: `<span class="math">${content}</span>` };
}

function matchWikilink(scan: ScanPosition): Construct | undefined {
  const { text, index, links } = scan;
  const embed = text.startsWith("![[", index);
  if (!embed && !text.startsWith("[[", index)) {
    return undefined;
  }
  const innerStart = index + (embed ? 3 : 2);
  const close = scan.memo.nextDoubleBracket[innerStart] ?? -1;
  if (close === -1) {
    return undefined;
  }
  const inner = text.slice(innerStart, close);
  return { end: close + 2, html: renderWikilink(inner, { embed, links }) };
}

function matchMarkdownLink(scan: ScanPosition): Construct | undefined {
  const { text, index, links } = scan;
  const image = text.charAt(index) === "!";
  const bracket = image ? index + 1 : index;
  if (text.charAt(bracket) !== "[") {
    return undefined;
  }
  const labelStart = bracket + 1;
  const labelEnd = scan.memo.nextBracket[labelStart] ?? -1;
  if (labelEnd === -1 || text.charAt(labelEnd + 1) !== "(") {
    return undefined;
  }
  const urlStart = labelEnd + 2;
  const urlEnd = findUrlEnd(scan.memo, { start: urlStart });
  if (urlEnd === -1) {
    return undefined;
  }
  const label = renderEmphasis(escapeHtml(text.slice(labelStart, labelEnd)));
  const url = text.slice(urlStart, urlEnd);
  return { end: urlEnd + 1, html: renderMarkdownLink(label, { url, image, links }) };
}

interface FindUrlEndOptions {
  start: number;
}

/** The `)` that balances the parentheses from `start` on, or -1. */
function findUrlEnd(memo: TextIndex, options: FindUrlEndOptions): number {
  const below = memo.nextBelow[options.start] ?? -1;
  return below === -1 ? -1 : below - 1;
}

function matchTag(scan: ScanPosition): Construct | undefined {
  const { text, index } = scan;
  if (text.charAt(index) !== "#") {
    return undefined;
  }
  if (index > 0 && !WHITESPACE.test(text.charAt(index - 1))) {
    return undefined;
  }
  const name = TAG_NAME.exec(text.slice(index + 1))?.[0] ?? "";
  if (name === "" || ALL_DIGITS.test(name)) {
    return undefined;
  }
  const end = index + 1 + name.length;
  const tag = text.slice(index, end);
  return { end, html: `<span class="tag">${tag}</span>` };
}

function matchNewline(scan: ScanPosition): Construct | undefined {
  if (scan.text.charAt(scan.index) !== "\n") {
    return undefined;
  }
  return { end: scan.index + 1, html: "<br>\n" };
}
