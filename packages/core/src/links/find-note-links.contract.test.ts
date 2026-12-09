import { describe, expect, test } from "vite-plus/test";
import { findNoteLinks } from "./find-note-links.ts";

describe("findNoteLinks finds every link and embed in the whole note", () => {
  test("gives a link and an embed with offsets counted from the start of the text", () => {
    const links = findNoteLinks("See [[deploy]] and ![[diagram]].\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[deploy]]",
        start: 4,
        end: 14,
        target: { text: "deploy", name: "deploy", subpath: { kind: "whole" } },
      },
      {
        kind: "embed",
        raw: "![[diagram]]",
        start: 19,
        end: 31,
        target: { text: "diagram", name: "diagram", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("keeps the kind, raw text and target of each link as findWikilinks gives them", () => {
    const links = findNoteLinks("[[ops/deploy#Steps|deploy it]] and ![[ops/deploy#^intro]]");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[ops/deploy#Steps|deploy it]]",
        start: 0,
        end: 30,
        target: {
          text: "ops/deploy#Steps",
          name: "deploy",
          subpath: { kind: "heading", headings: ["Steps"], text: "#Steps" },
        },
      },
      {
        kind: "embed",
        raw: "![[ops/deploy#^intro]]",
        start: 35,
        end: 57,
        target: {
          text: "ops/deploy#^intro",
          name: "deploy",
          subpath: { kind: "block", id: "intro", text: "#^intro" },
        },
      },
    ]);
  });

  test("counts start and end in code units, so an emoji before a link takes two", () => {
    const links = findNoteLinks("\u{1F600} [[a]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 3,
        end: 8,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("gives each link a text.slice(start, end) that is its raw text", () => {
    const text = "x [[a]] y ![[b]]\n";
    const links = findNoteLinks(text);
    expect(links.map((link) => text.slice(link.start, link.end))).toEqual(["[[a]]", "![[b]]"]);
  });

  test("finds a link in a when-expired property of the frontmatter, with offsets from the start", () => {
    const links = findNoteLinks('---\nwhen-expired: "[[archive]]"\n---\nBody [[x]]\n');
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[archive]]",
        start: 19,
        end: 30,
        target: { text: "archive", name: "archive", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[x]]",
        start: 41,
        end: 46,
        target: { text: "x", name: "x", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("counts a leading byte order mark before the content in the offsets", () => {
    const links = findNoteLinks("﻿---\nrelated: [[deploy]]\n---\nSee [[x]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[deploy]]",
        start: 14,
        end: 24,
        target: { text: "deploy", name: "deploy", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[x]]",
        start: 33,
        end: 38,
        target: { text: "x", name: "x", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("reads frontmatter lines as written, so a backtick fence in YAML hides no link after it", () => {
    const links = findNoteLinks('---\nnote: "```"\nrelated: [[a]]\n---\n[[b]]\n');
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 25,
        end: 30,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[b]]",
        start: 35,
        end: 40,
        target: { text: "b", name: "b", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("reads a note whose frontmatter has no closing line as content, from the start of the text", () => {
    const links = findNoteLinks("---\nrelated: [[deploy]]\nBody [[x]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[deploy]]",
        start: 13,
        end: 23,
        target: { text: "deploy", name: "deploy", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[x]]",
        start: 29,
        end: 34,
        target: { text: "x", name: "x", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("finds no link inside a fenced code block, fences included", () => {
    const links = findNoteLinks("Intro [[a]]\n```\n[[b]]\n```\nAfter [[c]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 6,
        end: 11,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[c]]",
        start: 32,
        end: 37,
        target: { text: "c", name: "c", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("finds no link inside a tilde fenced code block", () => {
    const links = findNoteLinks("~~~\n[[a]]\n~~~\n[[b]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[b]]",
        start: 14,
        end: 19,
        target: { text: "b", name: "b", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("skips a link inside an inline code span", () => {
    const links = findNoteLinks("Use `[[a]]` or [[b]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[b]]",
        start: 15,
        end: 20,
        target: { text: "b", name: "b", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("counts a link inside a % comment", () => {
    const links = findNoteLinks("%% [[hidden]] %%\n[[shown]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[hidden]]",
        start: 3,
        end: 13,
        target: { text: "hidden", name: "hidden", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[shown]]",
        start: 17,
        end: 26,
        target: { text: "shown", name: "shown", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("counts a link inside an indented code block", () => {
    const links = findNoteLinks("Para\n\n    [[code]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[code]]",
        start: 10,
        end: 18,
        target: { text: "code", name: "code", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("reads a Markdown link as no link", () => {
    const links = findNoteLinks("[see](old.md) and [[new]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[new]]",
        start: 18,
        end: 25,
        target: { text: "new", name: "new", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("ends a line at a line feed, so a carriage return before it is not part of the link", () => {
    const links = findNoteLinks("[[a]]\r\n[[b]]\r\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 0,
        end: 5,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[b]]",
        start: 7,
        end: 12,
        target: { text: "b", name: "b", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("does not let a link span two lines", () => {
    const links = findNoteLinks("[[a\nb]] [[c]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[c]]",
        start: 8,
        end: 13,
        target: { text: "c", name: "c", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("lists the links in the order they start in the text", () => {
    const links = findNoteLinks("[[one]] ![[two]]\n[[three]]\n");
    expect(links).toEqual([
      {
        kind: "link",
        raw: "[[one]]",
        start: 0,
        end: 7,
        target: { text: "one", name: "one", subpath: { kind: "whole" } },
      },
      {
        kind: "embed",
        raw: "![[two]]",
        start: 8,
        end: 16,
        target: { text: "two", name: "two", subpath: { kind: "whole" } },
      },
      {
        kind: "link",
        raw: "[[three]]",
        start: 17,
        end: 26,
        target: { text: "three", name: "three", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("gives an empty list for a text with no link", () => {
    expect(findNoteLinks("# Title\n\nPlain text with [bracket] and [[ unclosed\n")).toEqual([]);
  });
});
