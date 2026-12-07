import { isRule } from "./line-kind.ts";

/** A list item's marker: its indent width, kind, number and the text after the marker. */
export interface ListMarker {
  indent: number;
  ordered: boolean;
  number: number;
  rest: string;
}

const LEADING_WHITESPACE = /^[ \t]*/;
const MARKER = /^(?:([-*+])|(\d{1,9})[.)])(?=[ \t]|$)/;

/**
 * The list marker on a line, or `undefined`. Leading spaces and tabs give `indent` (tab 4, space 1); a
 * thematic break is never a marker. `rest` drops only the one space or tab after the marker.
 */
export function listMarkerOf(text: string): ListMarker | undefined {
  if (isRule(text)) return undefined;
  const lead = LEADING_WHITESPACE.exec(text)?.[0] ?? "";
  let indent = 0;
  for (const char of lead) {
    indent += char === "\t" ? 4 : 1;
  }
  const match = MARKER.exec(text.slice(lead.length));
  if (!match) return undefined;
  const digits = match[2];
  const afterMarker = text.slice(lead.length + match[0].length);
  const hasSeparator = afterMarker.startsWith(" ") || afterMarker.startsWith("\t");
  return {
    indent,
    ordered: digits !== undefined,
    number: digits === undefined ? 1 : Number(digits),
    rest: hasSeparator ? afterMarker.slice(1) : afterMarker,
  };
}
