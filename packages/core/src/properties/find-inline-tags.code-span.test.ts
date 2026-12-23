import { describe, expect, test } from "vite-plus/test";
import { findInlineTags } from "./find-inline-tags.ts";

describe("findInlineTags with a double-backtick code span", () => {
  test("skips a tag inside a double-backtick span that holds a single backtick", () => {
    expect(findInlineTags("`` #tag ` ``\n")).toEqual([]);
  });
});
