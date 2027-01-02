import { describe, expect, test } from "vite-plus/test";
import { hasUnclosedComment, scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines under a list item", () => {
  test("an underline at the item's content column is a heading, so an indented line after it is code", () => {
    expect(scanVisibleLines("- item\n  ===\n      %% open\n\nBody after\n")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "text", text: "  ===" },
      { kind: "text", text: "      %% open" },
      { kind: "text", text: "" },
      { kind: "text", text: "Body after" },
      { kind: "text", text: "" },
    ]);
    expect(hasUnclosedComment("- item\n  ===\n      %% open\n\nBody after\n")).toBe(false);
  });

  test("a thematic break ends the list paragraph, so a later underline is not lazy", () => {
    expect(hasUnclosedComment("- item\n---\n===\n    %% code")).toBe(false);
  });

  test("a plain continuation line keeps the list paragraph open, so an underline stays lazy", () => {
    expect(hasUnclosedComment("- item\nText\n===\n    %% open\nbody")).toBe(true);
  });

  test("an underline at the item's content column is a heading, so a shallower indent is a paragraph", () => {
    expect(hasUnclosedComment("- item\n  ===\n    %% open\n\nbody")).toBe(true);
  });

  test("an indented line that continues a paragraph is not code, so its comment mark opens a comment", () => {
    expect(hasUnclosedComment("Text\n    %% open\nbody")).toBe(true);
  });

  test("a tab after a list item's blank line is a paragraph indent, not code", () => {
    expect(hasUnclosedComment("- item\n\n\t%% open")).toBe(true);
  });

  test("a line indented less than the item's content keeps its text, so the item's indent is not subtracted", () => {
    expect(scanVisibleLines("- item\n  text\n x\n")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "text", text: "  text" },
      { kind: "text", text: " x" },
      { kind: "text", text: "" },
    ]);
  });

  test("a line after a tab-indented heading under an item is indented code, so its comment mark opens none", () => {
    expect(hasUnclosedComment("- item\n\t# A\n\t\t\t%% x")).toBe(false);
    expect(hasUnclosedComment("- item\n\t# A\n\t\t\t%% x\n\nbody")).toBe(false);
  });
});
