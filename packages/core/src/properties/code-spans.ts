/** The place of one inline code span in a line: `start` is its first character, `end` is after its last. */
export interface CodeSpan {
  start: number;
  end: number;
}

const codeSpanPattern = /(?<!`)(?<ticks>`+)(?!`)[^]*?(?<!`)\k<ticks>(?!`)/g;

/** The inline code spans of one line of text. */
export function codeSpans(text: string): CodeSpan[] {
  const spans: CodeSpan[] = [];
  for (const match of text.matchAll(codeSpanPattern)) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

/** Tells whether the character at `index` is inside one of the spans. */
export function isInSpan(spans: CodeSpan[], index: number): boolean {
  return spans.some((span) => index >= span.start && index < span.end);
}
