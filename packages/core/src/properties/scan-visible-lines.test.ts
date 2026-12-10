import { describe, expect, test } from "vite-plus/test";
import { hasUnclosedComment, scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines", () => {
  test("an indented code line right after a heading does not open a comment", () => {
    expect(scanVisibleLines("# Title\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "# Title" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("a fence of the same kind and length closes the block", () => {
    expect(scanVisibleLines("```\n%% in code\n```\nVisible")).toEqual([
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "%% in code", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("a fence of the other kind does not close the block", () => {
    expect(scanVisibleLines("```\n~~~\n%% x\n```\nVisible")).toEqual([
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "~~~", fence: "inside" },
      { kind: "code", text: "%% x", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("a shorter fence does not close the block", () => {
    expect(scanVisibleLines("````\n```\n%% x\n````\nVisible")).toEqual([
      { kind: "code", text: "````", fence: "open" },
      { kind: "code", text: "```", fence: "inside" },
      { kind: "code", text: "%% x", fence: "inside" },
      { kind: "code", text: "````", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("an indented code line after a setext heading underline does not open a comment", () => {
    expect(scanVisibleLines("Title\n=====\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "Title" },
      { kind: "text", text: "=====" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("zambil#288: an === line under a list item is lazy text, so the indented line after it is text", () => {
    expect(scanVisibleLines("- item\n===\n    %% open\nbody")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "text", text: "===" },
      { kind: "text", text: "    " },
      { kind: "text", text: "" },
    ]);
    expect(hasUnclosedComment("- item\n===\n    %% open\nbody")).toBe(true);
  });

  test("an === line under a quote is lazy text, and one under a plain paragraph still ends it", () => {
    expect(hasUnclosedComment("> quote\n==\n    %% open\nbody")).toBe(true);
    expect(hasUnclosedComment("- item\n\nTitle\n===\n    %% code")).toBe(false);
    expect(hasUnclosedComment("- item\n---\n    %% code")).toBe(false);
  });

  test("an indented code line after a thematic break does not open a comment", () => {
    expect(scanVisibleLines("Text\n\n---\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "Text" },
      { kind: "text", text: "" },
      { kind: "text", text: "---" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("an indented code line after a closing fence does not open a comment", () => {
    expect(scanVisibleLines("Intro line\n```\ncode\n```\n    %% hidden?\nsecret line\n")).toEqual([
      { kind: "text", text: "Intro line" },
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "code", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "    %% hidden?" },
      { kind: "text", text: "secret line" },
      { kind: "text", text: "" },
    ]);
  });

  test("an indented code block goes on over its next indented line", () => {
    expect(scanVisibleLines("    code\n    %% still code\n\nVisible")).toEqual([
      { kind: "text", text: "    code" },
      { kind: "text", text: "    %% still code" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible" },
    ]);
  });
});
