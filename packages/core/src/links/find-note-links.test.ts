import { describe, expect, test } from "vite-plus/test";
import { findNoteLinks } from "./find-note-links.ts";

describe("findNoteLinks", () => {
  test("gives an empty list for an empty text", () => {
    expect(findNoteLinks("")).toEqual([]);
  });

  test("counts a byte order mark with no frontmatter in the offsets", () => {
    expect(findNoteLinks("﻿[[a]]")).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 1,
        end: 6,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("finds links in a note that is only frontmatter", () => {
    expect(findNoteLinks("---\nrelated: [[a]]\n---\n")).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 13,
        end: 18,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("keeps an embed in frontmatter as an embed", () => {
    expect(findNoteLinks("---\ncover: ![[img]]\n---\n")).toEqual([
      {
        kind: "embed",
        raw: "![[img]]",
        start: 11,
        end: 19,
        target: { text: "img", name: "img", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("gives correct offsets after a CRLF fenced block", () => {
    expect(findNoteLinks("```\r\n[[a]]\r\n```\r\n[[b]]\r\n")).toEqual([
      {
        kind: "link",
        raw: "[[b]]",
        start: 17,
        end: 22,
        target: { text: "b", name: "b", subpath: { kind: "whole" } },
      },
    ]);
  });

  test("keeps a link in a comment that is never closed", () => {
    expect(findNoteLinks("%% start\n[[a]]\n")).toEqual([
      {
        kind: "link",
        raw: "[[a]]",
        start: 9,
        end: 14,
        target: { text: "a", name: "a", subpath: { kind: "whole" } },
      },
    ]);
  });
});
