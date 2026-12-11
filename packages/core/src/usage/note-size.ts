/** How long a text is: its words, and an estimate of the tokens a model reads for it. */
export interface NoteSize {
  words: number;
  tokens: number;
}

/**
 * Measures a text: words are its maximal runs of non-whitespace, and tokens are one per four Unicode code points, rounded up. The empty string measures zero of both.
 */
export function noteSize(text: string): NoteSize {
  const words = text.match(/\S+/gu)?.length ?? 0;
  const codePoints = [...text].length;
  return { words, tokens: Math.ceil(codePoints / 4) };
}

/**
 * Writes a size as one phrase, `<words> word[s], ~<tokens> token[s]`, singular only for a count of exactly one, with no thousands separator. Callers pass whole, non-negative counts.
 */
export function formatNoteSize(size: NoteSize): string {
  const wordUnit = size.words === 1 ? "word" : "words";
  const tokenUnit = size.tokens === 1 ? "token" : "tokens";
  return `${size.words} ${wordUnit}, ~${size.tokens} ${tokenUnit}`;
}
