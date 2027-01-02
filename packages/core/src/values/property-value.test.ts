import { describe, expect, test } from "vite-plus/test";
import type { PropertyValue } from "./property-value.ts";
import { findPropertyValue } from "./property-value.ts";
import { left } from "../either.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const root = "/repo";
const now = new Date(2026, 11, 15);
const models =
  "---\ndescription: Models.\nvalues: true\n---\n# G\n## workhorse\nopus\n## bad\none\ntwo\n";
const oldNote = "---\ndescription: Old.\nvalues: true\nexpires: 2020-01-01\n---\n## k\nv\n";
const plain = "---\ndescription: Plain.\n---\n## H\ntext\n";

interface ReadPropertyOptions {
  key?: string;
  files?: Record<string, string>;
  notePath?: string;
}

function readProperty(property: unknown, options: ReadPropertyOptions = {}): PropertyValue {
  const { key = "model", files = {}, notePath = "team.md" } = options;
  const allFiles = {
    "models.md": models,
    "old.md": oldNote,
    "plain.md": plain,
    "team.md": "---\ndescription: Team.\n---\n",
    ...files,
  };
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, allFiles) });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const note = loaded.value.notes.find((candidate) => candidate.path === notePath);
  if (note === undefined) throw new Error(`${notePath} was not loaded`);
  return findPropertyValue(property, { key, note, repo: loaded.value, now, cache: new Map() });
}

describe("findPropertyValue", () => {
  test("a quoted link to a heading gives the value", () => {
    expect(readProperty("[[models#workhorse]]")).toEqual({ kind: "value", text: "opus" });
  });

  test("a link with an alias or a Markdown link gives the value", () => {
    expect(readProperty("[[models#workhorse|fast]]")).toEqual({ kind: "value", text: "opus" });
    expect(readProperty("[x](models.md#workhorse)")).toEqual({ kind: "value", text: "opus" });
  });

  test("a list of two items is other", () => {
    expect(readProperty(["[[models#workhorse]]", "x"])).toEqual({ kind: "other" });
  });

  test("a list of one list of two names whose heading has no value is other", () => {
    expect(readProperty([["models#workhorse", "x"]])).toEqual({ kind: "other" });
    expect(readProperty([["a", "b"]])).toEqual({ kind: "other" });
    expect(readProperty([["C#", "Java"]])).toEqual({ kind: "other" });
    expect(readProperty([["plain#H", "x"]])).toEqual({ kind: "other" });
    expect(readProperty([["models#workhorse", { b: 1 }]])).toEqual({ kind: "other" });
  });

  test("plain text with no link is other", () => {
    expect(readProperty("opus")).toEqual({ kind: "other" });
  });

  test("a misspelled heading is a problem with the reason", () => {
    expect(readProperty("[[models#workhrse]]")).toEqual({
      kind: "problem",
      message:
        '`model`: [[models#workhrse]] points to no value: [[models]] has no heading "workhrse"',
    });
  });

  test("a heading with two lines is a problem", () => {
    expect(readProperty("[[models#bad]]")).toEqual({
      kind: "problem",
      message:
        '`model`: [[models#bad]] points to no value: heading "bad" has 2 lines; a value is one line of text',
    });
  });

  test("an expired values note is a problem", () => {
    expect(readProperty("[[old#k]]")).toEqual({
      kind: "problem",
      message: "`model`: [[old#k]] points to no value: [[old]] expired on 2020-01-01",
    });
  });

  test("a misspelled note name is a problem with a suggestion", () => {
    expect(readProperty("[[modles#workhorse]]")).toEqual({
      kind: "problem",
      message:
        '`model`: [[modles#workhorse]] points to no value: no note has the name "modles" (did you mean "models"?)',
    });
  });

  test("a note name that two notes use is a problem", () => {
    const files = { "sub/models.md": models };
    expect(readProperty("[[models#workhorse]]", { files })).toEqual({
      kind: "problem",
      message:
        '`model`: [[models#workhorse]] points to no value: 2 notes use the name "models": models.md, sub/models.md',
    });
  });

  test("an unquoted link is a problem, even when its value exists", () => {
    expect(readProperty([["models#workhorse"]])).toEqual({
      kind: "problem",
      message: '`model` must be text; put a link in quotes: "[[models#workhorse]]"',
    });
  });

  test("an unquoted link whose heading has a comma is a problem, even when its value exists", () => {
    const files = {
      "prices.md": "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n12\n",
    };
    expect(readProperty([["prices#price", "USD"]], { files })).toEqual({
      kind: "problem",
      message: '`model` must be text; put a link in quotes: "[[prices#price, USD]]"',
    });
  });

  test.each([
    { inner: ["prices#price", "USD"], link: "prices#price, USD" },
    { inner: ["prices#a", "b"], link: "prices#a,b" },
    { inner: ["prices#price", 5], link: "prices#price, 5" },
    { inner: ["prices#price", "USD|cost"], link: "prices#price, USD" },
  ])("an unquoted link with a comma is a problem: $link", ({ inner, link }) => {
    const files = {
      "prices.md":
        "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n5\n## a,b\n6\n## price, 5\n7\n",
    };
    expect(readProperty([inner], { files })).toEqual({
      kind: "problem",
      message: `\`model\` must be text; put a link in quotes: "[[${link}]]"`,
    });
  });

  test("an unquoted single name whose heading has two lines is a problem", () => {
    expect(readProperty([["models#bad"]])).toEqual({
      kind: "problem",
      message:
        '`model` must be text; put a link in quotes: "[[models#bad]]"; [[models#bad]] points to no value: heading "bad" has 2 lines; a value is one line of text',
    });
  });

  test("an unquoted single name with a misspelled heading says why", () => {
    expect(readProperty([["models#workhrse"]])).toEqual({
      kind: "problem",
      message:
        '`model` must be text; put a link in quotes: "[[models#workhrse]]"; [[models#workhrse]] points to no value: [[models]] has no heading "workhrse"',
    });
  });

  test("an unquoted single name with a misspelled note says why", () => {
    expect(readProperty([["modles#workhorse"]])).toEqual({
      kind: "problem",
      message:
        '`model` must be text; put a link in quotes: "[[modles#workhorse]]"; [[modles#workhorse]] points to no value: no note has the name "modles" (did you mean "models"?)',
    });
  });

  test("a split link names the spelling of its own key, not another key's", () => {
    const files = {
      "prices.md":
        "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n5\n## price,USD\n6\n",
      "team.md":
        '---\ndescription: Team.\nmodel: [[prices#price,USD]]\nnote: "[[prices#price, USD]]"\n---\n',
    };
    expect(readProperty([["prices#price", "USD"]], { files })).toEqual({
      kind: "problem",
      message: '`model` must be text; put a link in quotes: "[[prices#price,USD]]"',
    });
  });

  test("a split link whose note cannot be read falls back to the spaced spelling", () => {
    const files = {
      "prices.md":
        "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n5\n## price,USD\n6\n",
      "team.md": "---\ndescription: Team.\nmodel: [[prices#price,USD]]\n---\n",
    };
    const memory = memoryRepoFiles(root, { "models.md": models, ...files });
    const loaded = loadRepo(root, { files: memory });
    if (!loaded.ok) throw new Error("the memory repo did not load");
    const note = loaded.value.notes.find((candidate) => candidate.path === "team.md");
    if (note === undefined) throw new Error("team.md was not loaded");
    const unreadable = {
      ...memory,
      io: {
        ...memory.io,
        readText: (path: string) =>
          path.endsWith("/team.md") ? left(new Error("EACCES")) : memory.io.readText(path),
      },
    };
    const repo = { ...loaded.value, files: unreadable };
    expect(
      findPropertyValue([["prices#price", "USD"]], {
        key: "model",
        note,
        repo,
        now,
        cache: new Map(),
      }),
    ).toEqual({
      kind: "problem",
      message: '`model` must be text; put a link in quotes: "[[prices#price, USD]]"',
    });
  });

  test.each([
    { written: "[[prices#price,USD]]", link: "prices#price,USD" },
    { written: "[[prices#price, USD]]", link: "prices#price, USD" },
    { written: undefined, link: "prices#price, USD" },
  ])(
    "a split link with both headings as values names the written one: $link",
    ({ written, link }) => {
      const files = {
        "prices.md":
          "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n5\n## price,USD\n6\n",
        "team.md": `---\ndescription: Team.\n${written === undefined ? "" : `model: ${written}\n`}---\n`,
      };
      expect(readProperty([["prices#price", "USD"]], { files })).toEqual({
        kind: "problem",
        message: `\`model\` must be text; put a link in quotes: "[[${link}]]"`,
      });
    },
  );

  test("a quoted link whose heading has a comma gives the value", () => {
    const files = {
      "prices.md": "---\ndescription: Prices.\nvalues: true\n---\n## price, USD\n12\n",
    };
    expect(readProperty("[[prices#price, USD]]", { files })).toEqual({ kind: "value", text: "12" });
  });

  test("an unquoted link to a note or a plain note is other", () => {
    expect(readProperty([["models"]])).toEqual({ kind: "other" });
    expect(readProperty([["plain#H"]])).toEqual({ kind: "other" });
  });

  test("a link to a file with no file in the repo is other", () => {
    expect(readProperty("[[paper.pdf#Intro]]")).toEqual({ kind: "other" });
  });

  test("an expired note that is not a values note is other", () => {
    const files = { "gone.md": "---\ndescription: Gone.\nexpires: 2020-01-01\n---\n## k\nv\n" };
    expect(readProperty("[[gone#k]]", { files })).toEqual({ kind: "other" });
  });

  test("a link to a whole note, or a heading of a plain note, is other", () => {
    expect(readProperty("[[models]]")).toEqual({ kind: "other" });
    expect(readProperty("[[models#G]]")).toEqual({ kind: "other" });
    expect(readProperty("[[plain#H]]")).toEqual({ kind: "other" });
    expect(readProperty("[[plain#Z]]")).toEqual({ kind: "other" });
    expect(readProperty("[[plain]]")).toEqual({ kind: "other" });
  });

  test("a file link and a note named with a hash are other", () => {
    expect(readProperty("[[paper.pdf#page=3]]")).toEqual({ kind: "other" });
    expect(
      readProperty("[[C# notes]]", { files: { "C# notes.md": "---\ndescription: C.\n---\n" } }),
    ).toEqual({
      kind: "other",
    });
  });

  test("text with a link in it, an embed, a list, or a number is other", () => {
    expect(readProperty("use [[models#workhorse]]")).toEqual({ kind: "other" });
    expect(readProperty("![[models#workhorse]]")).toEqual({ kind: "other" });
    expect(readProperty(["[[models#workhorse]]"])).toEqual({ kind: "other" });
    expect(readProperty(3)).toEqual({ kind: "other" });
  });

  test("the when-expired key is other, even for a missing note", () => {
    expect(readProperty("[[modles]]", { key: "when-expired" })).toEqual({ kind: "other" });
  });

  test("a link to the heading of the values note itself resolves", () => {
    const files = { "models.md": `${models}## alias\n[[#workhorse]]\n` };
    expect(readProperty("[[models#workhorse]]", { files })).toEqual({
      kind: "value",
      text: "opus",
    });
  });

  test("a link to a heading of the values note itself, read from that note, resolves", () => {
    expect(readProperty("[[#workhorse]]", { notePath: "models.md" })).toEqual({
      kind: "value",
      text: "opus",
    });
  });

  test("an escape character in a link comes out escaped in the message", () => {
    expect(readProperty("[[models#a\tb]]")).toEqual({
      kind: "problem",
      message: '`model`: [[models#a\\tb]] points to no value: [[models]] has no heading "a\\tb"',
    });
  });

  test("a DEL character in a link comes out as an escape in the message", () => {
    expect(readProperty("[[models#a\u007fb]]")).toEqual({
      kind: "problem",
      message:
        '`model`: [[models#a\\u007fb]] points to no value: [[models]] has no heading "a\\u007fb"',
    });
  });
});
