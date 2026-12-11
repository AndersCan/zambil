import { describe, expect, test } from "vite-plus/test";
import { formatNoteSize, noteSize } from "./note-size.ts";

describe("noteSize", () => {
  test("a single character is one word and one token", () => {
    expect(noteSize("x")).toEqual({ words: 1, tokens: 1 });
  });

  test("twelve code points make exactly three tokens", () => {
    expect(noteSize("abcdefghijkl")).toEqual({ words: 1, tokens: 3 });
  });

  test("punctuation inside a run does not split a word", () => {
    expect(noteSize("a-b,c")).toEqual({ words: 1, tokens: 2 });
  });

  test("a combining mark counts as its own code point", () => {
    expect(noteSize("é")).toEqual({ words: 1, tokens: 1 });
  });

  test("four emoji are four code points and one token", () => {
    expect(noteSize("😀😀😀😀")).toEqual({ words: 1, tokens: 1 });
  });

  test("whitespace only with four code points is zero words and one token", () => {
    expect(noteSize("\n\n\n\n")).toEqual({ words: 0, tokens: 1 });
  });

  test("three spaces are zero words and one token", () => {
    expect(noteSize("   ")).toEqual({ words: 0, tokens: 1 });
  });
});

describe("formatNoteSize", () => {
  test("zero words with one token takes the plural word and the singular token", () => {
    expect(formatNoteSize({ words: 0, tokens: 1 })).toBe("0 words, ~1 token");
  });

  test("one word with zero tokens takes the singular word and the plural token", () => {
    expect(formatNoteSize({ words: 1, tokens: 0 })).toBe("1 word, ~0 tokens");
  });

  test("two words and two tokens take the plural of both", () => {
    expect(formatNoteSize({ words: 2, tokens: 2 })).toBe("2 words, ~2 tokens");
  });
});
