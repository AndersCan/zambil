import { describe, expect, test } from "vite-plus/test";
import { headingOf, isRule } from "./line-kind.ts";

describe("headingOf edges", () => {
  test("an empty line is not a heading", () => {
    expect(headingOf("")).toStrictEqual(undefined);
  });

  test("a line of only spaces is not a heading", () => {
    expect(headingOf("   ")).toStrictEqual(undefined);
  });

  test("a bare # followed by a tab is a level 1 heading with empty text", () => {
    expect(headingOf("#\t")).toStrictEqual({ level: 1, text: "" });
  });

  test("a line of only a closing run is a heading with empty text", () => {
    expect(headingOf("# #")).toStrictEqual({ level: 1, text: "" });
  });

  test("the level counts every # in the run up to six", () => {
    expect(headingOf("### Three")).toStrictEqual({ level: 3, text: "Three" });
  });

  test("a closing run is removed even when the text had trailing spaces after it", () => {
    expect(headingOf("### Deep ###   ")).toStrictEqual({ level: 3, text: "Deep" });
  });
});

describe("isRule edges", () => {
  test("asterisks and underscores with spaces between are a thematic break", () => {
    expect(isRule("_ _ _")).toStrictEqual(true);
  });

  test("a mix of break characters with spaces is not a thematic break", () => {
    expect(isRule("- *")).toStrictEqual(false);
  });

  test("a leading space count of exactly 3 is allowed", () => {
    expect(isRule("   ---")).toStrictEqual(true);
  });

  test("a line of only spaces is not a thematic break", () => {
    expect(isRule("   ")).toStrictEqual(false);
  });
});
