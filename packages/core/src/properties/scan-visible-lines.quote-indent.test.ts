import { describe, expect, test } from "vite-plus/test";
import { hasUnclosedComment, scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines after a blockquote", () => {
  test("indented code after a quote and a blank line is not a comment", () => {
    expect(hasUnclosedComment("> quote\n\n    %% open\nbody")).toBe(false);
  });

  test("a quote after a list item sets no content indent for the code after it", () => {
    expect(hasUnclosedComment("- item\n\n> quote\n\n    %% open\nbody")).toBe(false);
    expect(hasUnclosedComment("text\n\n> quote\n\n    %% open\nbody")).toBe(false);
  });

  test("a quote indented into a list item keeps the item's content indent", () => {
    expect(hasUnclosedComment("- item\n\n  > quote\n\n    %% open\nbody")).toBe(true);
  });

  test("the indented line after a quote and a blank line is shown as code", () => {
    expect(scanVisibleLines("> quote\n\n    %% open\nbody")).toEqual([
      { kind: "text", text: "> quote" },
      { kind: "text", text: "" },
      { kind: "text", text: "    %% open" },
      { kind: "text", text: "body" },
    ]);
  });
});
