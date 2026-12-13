import { describe, expect, test } from "vite-plus/test";
import { hasUnclosedComment, scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines after a blockquote", () => {
  test("indented code after a quote and a blank line is not a comment", () => {
    expect(hasUnclosedComment("> quote\n\n    %% open\nbody")).toBe(false);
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
