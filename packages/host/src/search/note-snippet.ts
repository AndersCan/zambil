import { escapeHtml } from "../inline/escape-html.ts";
import { findMatches } from "./search-query.ts";
import type { MatchRange } from "./search-query.ts";

/** The longest snippet, in UTF-16 code units of the line, before any `…` is added. */
export const snippetLength = 160;

/** How many code units of a cut line come before its first match. */
export const snippetLead = 60;

/** The terms to show, as `parseSearchQuery` gives them. */
export interface NoteSnippetOptions {
  terms: readonly string[];
}

/**
 * HTML of the first line of `body` holding a term, with each match in `<mark>`; `undefined` when no line
 * does. A long line is cut around its first match and marked with `…`; all text is HTML-escaped.
 */
export function noteSnippet(body: string, options: NoteSnippetOptions): string | undefined {
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    const matches = findMatches(line, { terms: options.terms });
    const [firstMatch] = matches;
    if (firstMatch !== undefined) return renderLine(line, { firstMatch, matches });
  }
  return undefined;
}

interface RenderLineOptions {
  firstMatch: MatchRange;
  matches: readonly MatchRange[];
}

function renderLine(line: string, options: RenderLineOptions): string {
  const cut = cutWindow(line, { firstStart: options.firstMatch.start });
  const lead = cut.start > 0 ? "…" : "";
  const tail = cut.end < line.length ? "…" : "";
  let html = "";
  let cursor = cut.start;
  for (const match of options.matches) {
    const start = Math.max(match.start, cut.start);
    const end = Math.min(match.end, cut.end);
    if (start >= end) continue;
    html += escapeHtml(line.slice(cursor, start));
    html += "<mark>" + escapeHtml(line.slice(start, end)) + "</mark>";
    cursor = end;
  }
  return lead + html + escapeHtml(line.slice(cursor, cut.end)) + tail;
}

interface CutWindowOptions {
  firstStart: number;
}

interface Cut {
  start: number;
  end: number;
}

function cutWindow(line: string, options: CutWindowOptions): Cut {
  const latestStart = Math.max(0, line.length - snippetLength);
  let start = Math.min(Math.max(0, options.firstStart - snippetLead), latestStart);
  let end = Math.min(start + snippetLength, line.length);
  if (splitsPair(line, { index: start })) start -= 1;
  if (splitsPair(line, { index: end })) end += 1;
  return { start, end };
}

interface SplitsPairOptions {
  index: number;
}

/** Whether `index` falls between the two halves of a surrogate pair; out of range, `charCodeAt` is NaN and both checks fail. */
function splitsPair(line: string, options: SplitsPairOptions): boolean {
  const before = line.charCodeAt(options.index - 1);
  const after = line.charCodeAt(options.index);
  const isHighBefore = before >= 0xd800 && before <= 0xdbff;
  const isLowAfter = after >= 0xdc00 && after <= 0xdfff;
  return isHighBefore && isLowAfter;
}
