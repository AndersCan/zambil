import { describe, expect, test } from "vite-plus/test";
import {
  filterText,
  findMatches,
  maxQueryLength,
  maxQueryParts,
  parseSearchQuery,
} from "./search-query.ts";

function numberedWord(position: number): string {
  const ordinal = position + 1;
  return `word${ordinal}`;
}

function numberedTopic(position: number): string {
  const ordinal = position + 1;
  return `topic${ordinal}`;
}

describe("parseSearchQuery contract", () => {
  test("the text splits at runs of whitespace, including tabs and newlines", () => {
    expect(parseSearchQuery("alpha   beta\tgamma\ndelta")).toStrictEqual({
      terms: ["alpha", "beta", "gamma", "delta"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("empty text gives no terms and no filters", () => {
    expect(parseSearchQuery("")).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a quoted part keeps its whitespace inside one token", () => {
    expect(parseSearchQuery('fix "the   build" now')).toStrictEqual({
      terms: ["fix", "the build", "now"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("an unclosed quote runs to the end of the text", () => {
    expect(parseSearchQuery('find "two words')).toStrictEqual({
      terms: ["find", "two words"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test('a quoted part belongs to the token it touches, so path:"..." is one filter', () => {
    expect(parseSearchQuery('path:"Daily Notes/2026" review')).toStrictEqual({
      terms: ["review"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: ["daily notes/2026"],
    });
  });

  test("a quoted part joins the text on both sides of it into one token", () => {
    expect(parseSearchQuery('pre"fix x"post')).toStrictEqual({
      terms: ["prefix xpost"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("quote characters are removed and the token is trimmed", () => {
    expect(parseSearchQuery('"  padded  "')).toStrictEqual({
      terms: ["padded"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("each run of whitespace left inside quotes becomes one space", () => {
    expect(parseSearchQuery('say "a\t\t b"')).toStrictEqual({
      terms: ["say", "a b"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("the filter fields tag, hook, kind and path are read in any letter case", () => {
    expect(parseSearchQuery("TAG:x Hook:y KIND:z PATH:w")).toStrictEqual({
      terms: [],
      tags: ["x"],
      hooks: ["y"],
      kinds: ["z"],
      paths: ["w"],
    });
  });

  test('a token that starts with a quote is a term, so "tag:x" is the term tag:x', () => {
    expect(parseSearchQuery('"tag:x"')).toStrictEqual({
      terms: ["tag:x"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a field name other than tag, hook, kind and path makes a term, so foo:x is a term", () => {
    expect(parseSearchQuery("foo:x")).toStrictEqual({
      terms: ["foo:x"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a filter value is the cleaned token after the first colon", () => {
    expect(parseSearchQuery('hook:a:b tag:"Deep Work"')).toStrictEqual({
      terms: [],
      tags: ["deep work"],
      hooks: ["a:b"],
      kinds: [],
      paths: [],
    });
  });

  test("a tag value is lowercased and loses one leading #, so tag:##Work is #work", () => {
    expect(parseSearchQuery("tag:##Work tag:#Inbox")).toStrictEqual({
      terms: [],
      tags: ["#work", "inbox"],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("kind and path values are lowercased", () => {
    expect(parseSearchQuery("kind:Meeting path:Projects/Alpha")).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: ["meeting"],
      paths: ["projects/alpha"],
    });
  });

  test("a hook value keeps its case as typed", () => {
    expect(parseSearchQuery("hook:OnSave")).toStrictEqual({
      terms: [],
      tags: [],
      hooks: ["OnSave"],
      kinds: [],
      paths: [],
    });
  });

  test("a term keeps its case as typed", () => {
    expect(parseSearchQuery("Budget")).toStrictEqual({
      terms: ["Budget"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a token or filter value that is empty after cleaning is dropped", () => {
    expect(parseSearchQuery('tag:# tag: "   " hook:')).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a term whose lowercase form equals an earlier term's is dropped, keeping the first", () => {
    expect(parseSearchQuery("Foo foo FOO bar")).toStrictEqual({
      terms: ["Foo", "bar"],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a filter value already in its list is dropped", () => {
    expect(parseSearchQuery("tag:Work tag:work tag:#WORK kind:Note kind:note")).toStrictEqual({
      terms: [],
      tags: ["work"],
      hooks: [],
      kinds: ["note"],
      paths: [],
    });
  });

  test("hook values are compared as typed, so Save and save are both kept", () => {
    expect(parseSearchQuery("hook:Save hook:save")).toStrictEqual({
      terms: [],
      tags: [],
      hooks: ["Save", "save"],
      kinds: [],
      paths: [],
    });
  });

  test("the terms list keeps only its first maxQueryParts values", () => {
    const typed = Array.from({ length: maxQueryParts + 1 }, (_, index) => numberedWord(index)).join(
      " ",
    );
    const kept = Array.from({ length: maxQueryParts }, (_, index) => numberedWord(index));
    expect(parseSearchQuery(typed)).toStrictEqual({
      terms: kept,
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a filter list keeps only its first maxQueryParts values", () => {
    const typed = Array.from(
      { length: maxQueryParts + 1 },
      (_, index) => `tag:${numberedTopic(index)}`,
    ).join(" ");
    const kept = Array.from({ length: maxQueryParts }, (_, index) => numberedTopic(index));
    expect(parseSearchQuery(typed)).toStrictEqual({
      terms: [],
      tags: kept,
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("a term that runs past maxQueryLength is cut at maxQueryLength code units", () => {
    expect(parseSearchQuery("a".repeat(maxQueryLength + 10))).toStrictEqual({
      terms: ["a".repeat(maxQueryLength)],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("text after the first maxQueryLength code units is ignored", () => {
    const long = "x".repeat(maxQueryLength);
    expect(parseSearchQuery(`${long} tail`)).toStrictEqual({
      terms: ["x".repeat(maxQueryLength)],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });

  test("an unclosed quote at the cut ends the token at the cut", () => {
    const long = "b".repeat(maxQueryLength);
    expect(parseSearchQuery(`"${long}`)).toStrictEqual({
      terms: ["b".repeat(maxQueryLength - 1)],
      tags: [],
      hooks: [],
      kinds: [],
      paths: [],
    });
  });
});

describe("findMatches contract", () => {
  test("a term matches in any letter case", () => {
    expect(findMatches("Budget BUDGET budget", { terms: ["budget"] })).toStrictEqual([
      { start: 0, end: 6 },
      { start: 7, end: 13 },
      { start: 14, end: 20 },
    ]);
  });

  test("every occurrence of every term counts", () => {
    expect(findMatches("cat and dog and cat", { terms: ["cat", "dog"] })).toStrictEqual([
      { start: 0, end: 3 },
      { start: 8, end: 11 },
      { start: 16, end: 19 },
    ]);
  });

  test("the ranges come sorted by start, whichever term came first", () => {
    expect(findMatches("cat dog", { terms: ["dog", "cat"] })).toStrictEqual([
      { start: 0, end: 3 },
      { start: 4, end: 7 },
    ]);
  });

  test("an empty term is skipped", () => {
    expect(findMatches("cat", { terms: ["", "cat"] })).toStrictEqual([{ start: 0, end: 3 }]);
  });

  test("overlapping ranges are merged into one range that covers both", () => {
    expect(findMatches("meeting notes", { terms: ["meeting notes", "notes"] })).toStrictEqual([
      { start: 0, end: 13 },
    ]);
  });

  test("touching ranges, where one ends where the next starts, are merged", () => {
    expect(findMatches("foobar", { terms: ["foo", "bar"] })).toStrictEqual([{ start: 0, end: 6 }]);
  });

  test("occurrences of one term that overlap are not both counted, since matching moves past each match", () => {
    expect(findMatches("ababa", { terms: ["aba"] })).toStrictEqual([{ start: 0, end: 3 }]);
  });

  test("no terms gives an empty list", () => {
    expect(findMatches("budget", { terms: [] })).toStrictEqual([]);
  });

  test("no term found gives an empty list", () => {
    expect(findMatches("budget", { terms: ["zebra"] })).toStrictEqual([]);
  });

  test("empty text gives an empty list", () => {
    expect(findMatches("", { terms: ["a"] })).toStrictEqual([]);
  });

  test("a dot in a term matches only a literal dot", () => {
    expect(findMatches("a.b axb", { terms: ["a.b"] })).toStrictEqual([{ start: 0, end: 3 }]);
  });

  test("each of the listed special characters in a term is matched literally", () => {
    const special = "\\^$.*+?()[]{}|/";
    expect(findMatches(`before ${special} after`, { terms: [special] })).toStrictEqual([
      { start: 7, end: 22 },
    ]);
  });

  test("a hyphen in a term is matched as itself, since only the listed characters are escaped", () => {
    expect(findMatches("v1-2 v12", { terms: ["1-2"] })).toStrictEqual([{ start: 1, end: 4 }]);
  });

  test("a term that would be an invalid pattern unescaped does not throw", () => {
    expect(findMatches("(draft) [v2]", { terms: ["(", "[v2"] })).toStrictEqual([
      { start: 0, end: 1 },
      { start: 8, end: 11 },
    ]);
  });
});

describe("filterText contract", () => {
  test("the text is the field, a colon, then the value", () => {
    expect(filterText("tag", { value: "inbox" })).toStrictEqual("tag:inbox");
  });

  test("the field name is written as given, so a path filter starts with path:", () => {
    expect(filterText("path", { value: "projects/alpha" })).toStrictEqual("path:projects/alpha");
  });

  test("a value with whitespace is wrapped in double quotes", () => {
    expect(filterText("path", { value: "Daily Notes" })).toStrictEqual('path:"Daily Notes"');
  });

  test("whitespace includes a tab, so the value is wrapped in double quotes", () => {
    expect(filterText("kind", { value: "meeting\tnotes" })).toStrictEqual('kind:"meeting\tnotes"');
  });

  test("each double quote is removed before the whitespace check", () => {
    expect(filterText("path", { value: 'a "quoted" word' })).toStrictEqual('path:"a quoted word"');
  });

  test("a value whose only whitespace was quotes is not wrapped", () => {
    expect(filterText("tag", { value: '"x"' })).toStrictEqual("tag:x");
  });

  test("a lone high surrogate becomes U+FFFD", () => {
    expect(filterText("tag", { value: "\uD83Dx" })).toStrictEqual("tag:\uFFFDx");
  });

  test("a lone low surrogate becomes U+FFFD", () => {
    expect(filterText("kind", { value: "tea\uDE00" })).toStrictEqual("kind:tea\uFFFD");
  });

  test("a valid surrogate pair is kept as it is", () => {
    expect(filterText("tag", { value: "\u{1F389}" })).toStrictEqual("tag:\u{1F389}");
  });

  test("parseSearchQuery reads a written path filter back as that filter", () => {
    expect(parseSearchQuery(filterText("path", { value: "daily notes" }))).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: [],
      paths: ["daily notes"],
    });
  });

  test("parseSearchQuery reads back a value whose quotes were removed", () => {
    expect(parseSearchQuery(filterText("path", { value: 'a "quoted" word' }))).toStrictEqual({
      terms: [],
      tags: [],
      hooks: [],
      kinds: [],
      paths: ["a quoted word"],
    });
  });
});
