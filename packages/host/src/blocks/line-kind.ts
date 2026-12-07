/** A heading line's level (count of `#`) and its text. */
export interface Heading {
  level: number;
  text: string;
}

const HEADING_LINE = /^ {0,3}(#{1,6})(?:[ \t]|$)([\s\S]*)$/;
const CLOSING_RUN = /(?:^|[ \t])#+$/;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/**
 * The heading on a line, or `undefined`. `text` is trimmed and has any closing run of `#` removed,
 * so a caller gets the heading's words only; a `#` with no space before it is kept as text.
 */
export function headingOf(text: string): Heading | undefined {
  const match = HEADING_LINE.exec(text);
  if (!match) return undefined;
  const level = (match[1] ?? "").length;
  const rest = (match[2] ?? "").trim();
  return { level, text: rest.replace(CLOSING_RUN, "").trim() };
}

/**
 * Whether a line is a thematic break (`---`, `* * *`, `___`). Only spaces and tabs may surround the
 * marks, and up to 3 leading spaces are allowed; any other text on the line makes it not a break.
 */
export function isRule(text: string): boolean {
  return THEMATIC_BREAK.test(text);
}
