import { describe, expect, test } from "vite-plus/test";
import { formatNoteSize, noteSize } from "./note-size.ts";

/**
 * Inputs where two honest implementers could differ. Each is an UNDECIDED line:
 * UNDECIDED: formatNoteSize with a non-integer or negative word or token count; the contract gives no output for them.
 */

describe("noteSize", () => {
  test("words are the maximal runs of non-whitespace characters, split by spaces, tabs and newlines", () => {
    expect(noteSize("Use  zambil\tload\nnotes.md  ")).toEqual({ words: 4, tokens: 7 });
  });

  test("tokens are Math.ceil of the code point count over 4: four code points make one token", () => {
    expect(noteSize("load")).toEqual({ words: 1, tokens: 1 });
  });

  test("tokens are Math.ceil of the code point count over 4: five code points make two tokens", () => {
    expect(noteSize("notes")).toEqual({ words: 1, tokens: 2 });
  });

  test("tokens are Math.ceil of the code point count over 4: eight code points make two tokens", () => {
    expect(noteSize("load all")).toEqual({ words: 2, tokens: 2 });
  });

  test("tokens are Math.ceil of the code point count over 4: nine code points make three tokens", () => {
    expect(noteSize("load note")).toEqual({ words: 2, tokens: 3 });
  });

  test("tokens count Unicode code points, so each emoji counts once and not as its two UTF-16 units", () => {
    expect(noteSize("😀😀😀😀😀")).toEqual({ words: 1, tokens: 2 });
  });

  test("the empty string is zero words and zero tokens", () => {
    expect(noteSize("")).toEqual({ words: 0, tokens: 0 });
  });

  test("whitespace only is zero words, and its tokens come from its code points as above", () => {
    expect(noteSize(" \n\t  ")).toEqual({ words: 0, tokens: 2 });
  });

  test("a non-breaking space separates words, as the whitespace class of /\\S+/gu does", () => {
    expect(noteSize("alpha beta")).toEqual({ words: 2, tokens: 3 });
  });
});

describe("formatNoteSize", () => {
  test("a word count of one is written as the singular word", () => {
    expect(formatNoteSize({ words: 1, tokens: 5 })).toBe("1 word, ~5 tokens");
  });

  test("a token count of one is written as the singular token", () => {
    expect(formatNoteSize({ words: 3, tokens: 1 })).toBe("3 words, ~1 token");
  });

  test("a count of zero is written with the plural words and tokens", () => {
    expect(formatNoteSize({ words: 0, tokens: 0 })).toBe("0 words, ~0 tokens");
  });

  test("any count other than one, such as 42 words and 310 tokens, takes the plural", () => {
    expect(formatNoteSize({ words: 42, tokens: 310 })).toBe("42 words, ~310 tokens");
  });

  test("numbers are written with no thousands separator: 1200 words, ~1 token", () => {
    expect(formatNoteSize({ words: 1200, tokens: 1 })).toBe("1200 words, ~1 token");
  });
});
