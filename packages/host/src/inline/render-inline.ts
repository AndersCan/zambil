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
  let html = "";
  let plain = "";
  let index = 0;
  while (index !== text.length) {
    const construct = matchConstruct({ text, index, links: options.links });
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
}

interface Construct {
  end: number;
  html: string;
}

const TAG_NAME = /^[\p{L}0-9_/-]+/u;
const ALL_DIGITS = /^[0-9]+$/;
const DIGIT = /^[0-9]$/;
const WHITESPACE = /^\s$/;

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
  for (
    let cursor = text.indexOf("$", contentStart + 1);
    cursor !== -1;
    cursor = text.indexOf("$", cursor + 1)
  ) {
    const before = text.charAt(cursor - 1);
    const after = text.charAt(cursor + 1);
    const isBlockedCloser = before === " " || before === "$";
    const isBlockedAfter = after === "$" || DIGIT.test(after);
    if (isBlockedCloser || isBlockedAfter) {
      continue;
    }
    const content = escapeHtml(text.slice(contentStart, cursor));
    return { end: cursor + 1, html: `<span class="math">${content}</span>` };
  }
  return undefined;
}

function matchWikilink(scan: ScanPosition): Construct | undefined {
  const { text, index, links } = scan;
  const embed = text.startsWith("![[", index);
  if (!embed && !text.startsWith("[[", index)) {
    return undefined;
  }
  const innerStart = index + (embed ? 3 : 2);
  const close = text.indexOf("]]", innerStart);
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
  const labelEnd = text.indexOf("]", labelStart);
  if (labelEnd === -1 || text.charAt(labelEnd + 1) !== "(") {
    return undefined;
  }
  const urlStart = labelEnd + 2;
  const urlEnd = findUrlEnd(text, { start: urlStart });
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

function findUrlEnd(text: string, options: FindUrlEndOptions): number {
  let depth = 0;
  for (const [offset, character] of text.slice(options.start).split("").entries()) {
    const cursor = options.start + offset;
    switch (character) {
      case "(":
        depth += 1;
        break;
      case ")":
        if (depth === 0) {
          return cursor;
        }
        depth -= 1;
        break;
      default:
        break;
    }
  }
  return -1;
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
