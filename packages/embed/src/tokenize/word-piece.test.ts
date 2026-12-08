import { describe, expect, test } from "vite-plus/test";
import { parseVocabulary, tokenize } from "./word-piece.ts";

const vocabularyText = [
  "[PAD]",
  "[UNK]",
  "[CLS]",
  "[SEP]",
  "for",
  "loop",
  "##s",
  ",",
  "naive",
  "##ly",
  "x",
].join("\n");

function vocabulary() {
  const parsed = parseVocabulary(vocabularyText);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

describe("tokenize", () => {
  test("lowercases, strips accents, splits punctuation and words into pieces", () => {
    const ids = tokenize("For\tLOOPS, naïvely!  loopz", {
      vocabulary: vocabulary(),
      maxTokens: 512,
    });
    expect(ids).toEqual([2, 4, 5, 6, 7, 8, 9, 1, 1, 3]);
  });

  test("gives a huge text the same ids as its start", () => {
    const start = "loops ".repeat(100);
    const tail = "for ".repeat(250_000);
    const huge = `${start}${tail}`;
    const options = { vocabulary: vocabulary(), maxTokens: 5 };
    expect(tokenize(huge, options)).toEqual(tokenize(start, options));
  });

  test("cuts a long text so that the start and end tokens still fit", () => {
    const ids = tokenize("x x x x x x", { vocabulary: vocabulary(), maxTokens: 5 });
    expect(ids).toEqual([2, 10, 10, 10, 3]);
  });

  test("keeps the last tokens of a long text after the prefix when keep is end", () => {
    const text = `${"for ".repeat(300)}loop loop x`;
    const ids = tokenize(text, {
      vocabulary: vocabulary(),
      maxTokens: 6,
      prefix: "x ",
      keep: "end",
    });
    expect(ids).toEqual([2, 10, 5, 5, 10, 3]);
  });

  test("keeps the first tokens after the prefix when keep is start", () => {
    const ids = tokenize("for loop loop x", {
      vocabulary: vocabulary(),
      maxTokens: 5,
      prefix: "x ",
      keep: "start",
    });
    expect(ids).toEqual([2, 10, 4, 5, 3]);
  });

  test("gives a short text with a prefix the same ids as the prefix and text joined", () => {
    // The query prefix from candidate-models.ts. It ends in a space, so it ends a word.
    const prefix = "Represent this sentence for searching relevant passages: ";
    const text = "how do I deploy the blog?";
    for (const keep of ["start", "end"] as const) {
      const separate = tokenize(text, { vocabulary: vocabulary(), maxTokens: 512, prefix, keep });
      const joined = tokenize(`${prefix}${text}`, { vocabulary: vocabulary(), maxTokens: 512 });
      expect(separate).toEqual(joined);
    }
  });
});

describe("parseVocabulary", () => {
  test("needs the special tokens", () => {
    expect(parseVocabulary("for\nloop\n")).toEqual({
      ok: false,
      error: "the vocabulary has no [CLS], [SEP] or [UNK] token",
    });
  });
});
