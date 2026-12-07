import { describe, expect, test } from "vite-plus/test";
import { findWidgetBlocks } from "./find-widget-blocks.ts";

describe("findWidgetBlocks edges", () => {
  test("returns nothing for empty content", () => {
    expect(findWidgetBlocks("")).toEqual([]);
  });

  test("returns nothing when there is no fence", () => {
    expect(findWidgetBlocks("# Title\nplain text\n")).toEqual([]);
  });

  test("reads a tilde fence as a block too", () => {
    expect(findWidgetBlocks("~~~zambil-a\nx\n~~~")).toEqual([
      { widget: "a", body: "x", line: 1, closed: true },
    ]);
  });

  test("accepts a fence indented up to three spaces", () => {
    expect(findWidgetBlocks("   ```zambil-a\n   x\n   ```")).toEqual([
      { widget: "a", body: "   x", line: 1, closed: true },
    ]);
  });

  test("takes the info string's first word after leading spaces", () => {
    expect(findWidgetBlocks("```   zambil-a\nx\n```")).toEqual([
      { widget: "a", body: "x", line: 1, closed: true },
    ]);
  });

  test("reads a zambil- fence with a space before it as a non-widget block", () => {
    expect(findWidgetBlocks("``` zambil-\nx\n```")).toEqual([]);
  });

  test("returns an unclosed widget block that has no body lines", () => {
    expect(findWidgetBlocks("```zambil-a")).toEqual([
      { widget: "a", body: "", line: 1, closed: false },
    ]);
  });

  test("drops the trailing newline artifact, so an unclosed block with a blank last line keeps it", () => {
    expect(findWidgetBlocks("```zambil-a\nx\n\n")).toEqual([
      { widget: "a", body: "x\n", line: 1, closed: false },
    ]);
  });

  test("returns nothing for an unclosed non-widget fence at the end", () => {
    expect(findWidgetBlocks("```ts\nconst a = 1;\n")).toEqual([]);
  });

  test("keeps the line number of a block after an unclosed non-widget fence is closed", () => {
    const content = ["```ts", "x", "```", "", "```zambil-a", "y", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([{ widget: "a", body: "y", line: 5, closed: true }]);
  });

  test("returns two adjacent widget blocks separately", () => {
    const content = ["```zambil-a", "1", "```", "```zambil-b", "2", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([
      { widget: "a", body: "1", line: 1, closed: true },
      { widget: "b", body: "2", line: 4, closed: true },
    ]);
  });

  test("keeps a fence-looking line that is not only backticks inside the body", () => {
    const content = ["```zambil-a", "```js", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([
      { widget: "a", body: "```js", line: 1, closed: true },
    ]);
  });
});
