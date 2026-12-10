import { describe, expect, test } from "vite-plus/test";
import {
  filterText,
  findMatches,
  maxQueryLength,
  maxQueryParts,
  parseSearchQuery,
} from "./search-query.ts";

describe("parseSearchQuery", () => {
  test("reads each filter into its own list and the rest into terms", () => {
    expect(
      parseSearchQuery("budget tag:Work hook:OnSave kind:Meeting path:Daily/Notes"),
    ).toStrictEqual({
      terms: ["budget"],
      tags: ["work"],
      hooks: ["OnSave"],
      kinds: ["meeting"],
      paths: ["daily/notes"],
    });
  });

  test("a tag loses one leading # after lowercasing, and a second # stays", () => {
    expect(parseSearchQuery("tag:#Work tag:##Work")).toStrictEqual({
      terms: [],
      tags: ["work", "#work"],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a quoted path keeps its spaces and lowercases", () => {
    expect(parseSearchQuery('path:"Daily Notes"')).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: [],
      paths: ["daily notes"],
    });
  });

  test("a filter with no value is dropped and does not become a term", () => {
    expect(parseSearchQuery("tag: budget")).toStrictEqual({
      terms: ["budget"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a term repeated in another case is dropped and the first case is kept", () => {
    expect(parseSearchQuery("Budget budget BUDGET")).toStrictEqual({
      terms: ["Budget"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a repeated hook value is dropped", () => {
    expect(parseSearchQuery("hook:x hook:x")).toStrictEqual({
      terms: [],
      tags: [],
      hooks: ["x"],
      kinds: [],
      paths: [],
    });
  });

  test("the list keeps the first maxQueryParts values and no more", () => {
    const typed = Array.from({ length: maxQueryParts + 2 }, (_, index) => `path:p${index}`).join(
      " ",
    );
    const kept = Array.from({ length: maxQueryParts }, (_, index) => `p${index}`);
    expect(parseSearchQuery(typed).paths).toStrictEqual(kept);
  });

  test("the cap on terms counts only kept terms", () => {
    const words = Array.from({ length: maxQueryParts }, (_, index) => `w${index}`);
    const joined = words.join(" ");
    const typed = `${joined} w0 w1`;
    expect(parseSearchQuery(typed).terms).toStrictEqual(words);
  });

  test("the read stops at maxQueryLength, so a filter past the cut is ignored", () => {
    const filler = "a ".repeat(maxQueryLength / 2);
    expect(parseSearchQuery(`${filler}tag:late`)).toStrictEqual({
      terms: ["a"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("empty text and whitespace-only text give empty lists", () => {
    const empty = { terms: [], tags: [], hooks: [], kinds: [], paths: [] };
    expect(parseSearchQuery("")).toStrictEqual(empty);
    expect(parseSearchQuery(" \t\n ")).toStrictEqual(empty);
  });

  test("a quote-only token is dropped", () => {
    expect(parseSearchQuery('"" x')).toStrictEqual({
      terms: ["x"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });
});

describe("findMatches", () => {
  test("a term is found in any case and each occurrence is a range", () => {
    expect(findMatches("Cat cat", { terms: ["CAT"] })).toStrictEqual([
      { start: 0, end: 3 },
      { start: 4, end: 7 },
    ]);
  });

  test("ranges that are apart stay apart", () => {
    expect(findMatches("ab cd ab", { terms: ["ab"] })).toStrictEqual([
      { start: 0, end: 2 },
      { start: 6, end: 8 },
    ]);
  });

  test("a range that sits inside another is absorbed into it", () => {
    expect(findMatches("alphabet", { terms: ["alphabet", "bet"] })).toStrictEqual([
      { start: 0, end: 8 },
    ]);
  });

  test("a range that starts before and ends after another grows to cover both", () => {
    expect(findMatches("xabcdx", { terms: ["abc", "bcd"] })).toStrictEqual([{ start: 1, end: 5 }]);
  });

  test("ranges from different terms sort by start", () => {
    expect(findMatches("two one", { terms: ["one", "two"] })).toStrictEqual([
      { start: 0, end: 3 },
      { start: 4, end: 7 },
    ]);
  });

  test("a term that is only a regex metacharacter is matched literally", () => {
    expect(findMatches("a*b aab", { terms: ["a*"] })).toStrictEqual([{ start: 0, end: 2 }]);
  });

  test("a slash in a term is matched literally", () => {
    expect(findMatches("a/b ab", { terms: ["a/b"] })).toStrictEqual([{ start: 0, end: 3 }]);
  });

  test("a phrase matches a run of several spaces between its words", () => {
    expect(findMatches("Simmer  the bones.", { terms: ["simmer the"] })).toStrictEqual([
      { start: 0, end: 11 },
    ]);
  });

  test("a phrase matches words split by a newline", () => {
    expect(findMatches("Simmer\nthe bones", { terms: ["simmer the"] })).toStrictEqual([
      { start: 0, end: 10 },
    ]);
  });

  test("an empty text with no terms gives an empty list", () => {
    expect(findMatches("", { terms: [] })).toStrictEqual([]);
  });

  test("a term with no occurrence beside an empty term gives an empty list", () => {
    expect(findMatches("abc", { terms: ["", "z"] })).toStrictEqual([]);
  });
});

describe("filterText", () => {
  test("a value without whitespace is not quoted", () => {
    expect(filterText("hook", { value: "OnSave" })).toStrictEqual("hook:OnSave");
  });

  test("a value with whitespace is quoted", () => {
    expect(filterText("tag", { value: "deep work" })).toStrictEqual('tag:"deep work"');
  });

  test("a quote removed from a value can leave no whitespace, so the value is not quoted", () => {
    expect(filterText("kind", { value: '"a"' })).toStrictEqual("kind:a");
  });

  test("a value with a valid surrogate pair keeps it", () => {
    expect(filterText("tag", { value: "\u{1F600} x" })).toStrictEqual('tag:"\u{1F600} x"');
  });
});
