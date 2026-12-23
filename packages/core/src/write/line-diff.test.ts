import { describe, expect, test } from "vite-plus/test";
import { type DiffLine, lineDiff } from "./line-diff.ts";

describe("lineDiff", () => {
  test("a changed middle line gives removed then added between same lines", () => {
    expect(lineDiff("a\nx\nb", { after: "a\ny\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "removed", text: "x" },
      { kind: "added", text: "y" },
      { kind: "same", text: "b" },
    ]);
  });

  test("a line inserted at the end is added", () => {
    expect(lineDiff("a", { after: "a\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "added", text: "b" },
    ]);
  });

  test("a line deleted from the end is removed", () => {
    expect(lineDiff("a\nb", { after: "a" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
    ]);
  });

  test("CRLF on both sides with a changed line compares the stripped lines", () => {
    expect(lineDiff("a\r\nx\r\n", { after: "a\r\ny\r\n" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "removed", text: "x" },
      { kind: "added", text: "y" },
    ]);
  });

  test("a blank line between lines is an ordinary empty line", () => {
    expect(lineDiff("a\n\nb", { after: "a\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "removed", text: "" },
      { kind: "same", text: "b" },
    ]);
  });

  test("a text of one newline against itself is one same empty line", () => {
    expect(lineDiff("\n", { after: "\n" })).toStrictEqual<DiffLine[]>([{ kind: "same", text: "" }]);
  });

  test("two empty texts have no lines", () => {
    expect(lineDiff("", { after: "" })).toStrictEqual<DiffLine[]>([]);
  });

  test("a large before with an empty after is under the limit and gives every line removed", () => {
    const before = Array.from({ length: 2500 }, (_, index) => `l${index}`).join("\n");
    const lines = lineDiff(before, { after: "" });
    expect(lines).toHaveLength(2500);
    expect(lines.every((line) => line.kind === "removed")).toBe(true);
  });
});
