import { describe, expect, test } from "vite-plus/test";
import { type DiffLine, lineDiff, maxDiffPairs } from "./line-diff.ts";

/** `count` distinct lines, joined with `\n`: `l0\nl1\n...`. */
function numberedLines(count: number): string {
  return Array.from({ length: count }, (_, index) => `l${index}`).join("\n");
}

describe("lineDiff", () => {
  test("equal texts give every line as same", () => {
    expect(lineDiff("a\nb", { after: "a\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  test("two empty texts have no lines", () => {
    expect(lineDiff("", { after: "" })).toStrictEqual<DiffLine[]>([]);
  });

  test("an empty before gives every line of after as added", () => {
    expect(lineDiff("", { after: "a" })).toStrictEqual<DiffLine[]>([{ kind: "added", text: "a" }]);
  });

  test("an empty after gives every line of before as removed", () => {
    expect(lineDiff("a", { after: "" })).toStrictEqual<DiffLine[]>([
      { kind: "removed", text: "a" },
    ]);
  });

  test("a trailing newline on before adds no empty line", () => {
    expect(lineDiff("a\n", { after: "a" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
    ]);
  });

  test("a trailing newline on after adds no empty line", () => {
    expect(lineDiff("a", { after: "a\n" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
    ]);
  });

  test("only the one final newline is dropped, so a blank line before it stays", () => {
    expect(lineDiff("a\n\n", { after: "a" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "removed", text: "" },
    ]);
  });

  test("a text of one newline has one empty line", () => {
    expect(lineDiff("\n", { after: "" })).toStrictEqual<DiffLine[]>([
      { kind: "removed", text: "" },
    ]);
  });

  test("CRLF in before equals LF in after", () => {
    expect(lineDiff("a\r\nb", { after: "a\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  test("CRLF in after equals LF in before", () => {
    expect(lineDiff("a\nb", { after: "a\r\nb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  test("a CRLF trailing newline is dropped like an LF one", () => {
    expect(lineDiff("a\r\n", { after: "a\n" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a" },
    ]);
  });

  test("a lone CR is not turned into a newline", () => {
    expect(lineDiff("a\rb", { after: "a\rb" })).toStrictEqual<DiffLine[]>([
      { kind: "same", text: "a\rb" },
    ]);
  });

  test("a b against b a gives removed a, same b, added a", () => {
    expect(lineDiff("a\nb", { after: "b\na" })).toStrictEqual<DiffLine[]>([
      { kind: "removed", text: "a" },
      { kind: "same", text: "b" },
      { kind: "added", text: "a" },
    ]);
  });

  test("when neither side's next line matches, a tie gives removed then added", () => {
    expect(lineDiff("a", { after: "b" })).toStrictEqual<DiffLine[]>([
      { kind: "removed", text: "a" },
      { kind: "added", text: "b" },
    ]);
  });

  test("a line of before is removed when skipping it keeps at least as much common text", () => {
    expect(lineDiff("a\nb", { after: "b" })).toStrictEqual<DiffLine[]>([
      { kind: "removed", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  test("a line of after is added when skipping it keeps more common text", () => {
    expect(lineDiff("x", { after: "y\nx" })).toStrictEqual<DiffLine[]>([
      { kind: "added", text: "y" },
      { kind: "same", text: "x" },
    ]);
  });

  test("the same text as 2001 by 2001 lines is over maxDiffPairs, so it gives every before line removed then every after line added", () => {
    expect(maxDiffPairs).toStrictEqual(4_000_000);
    const text = numberedLines(2001);
    const expected: DiffLine[] = [
      ...Array.from({ length: 2001 }, (_, k) => ({ kind: "removed" as const, text: `l${k}` })),
      ...Array.from({ length: 2001 }, (_, k) => ({ kind: "added" as const, text: `l${k}` })),
    ];
    expect(lineDiff(text, { after: text })).toStrictEqual(expected);
  });

  test("2000 by 2000 lines is exactly maxDiffPairs, so it is still searched and gives same lines", () => {
    const text = numberedLines(2000);
    const expected: DiffLine[] = Array.from({ length: 2000 }, (_, k) => ({
      kind: "same" as const,
      text: `l${k}`,
    }));
    expect(lineDiff(text, { after: text })).toStrictEqual(expected);
  });

  test("over the limit with unequal sizes gives the fallback, not the search", () => {
    // 4001 x 1000 = 4,001,000 pairs. The first 1000 lines are shared, so a search would give same lines.
    const expected: DiffLine[] = [
      ...Array.from({ length: 4001 }, (_, k) => ({ kind: "removed" as const, text: `l${k}` })),
      ...Array.from({ length: 1000 }, (_, k) => ({ kind: "added" as const, text: `l${k}` })),
    ];
    expect(lineDiff(numberedLines(4001), { after: numberedLines(1000) })).toStrictEqual(expected);
  });
});
