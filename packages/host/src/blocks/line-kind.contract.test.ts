import { describe, expect, test } from "vite-plus/test";
import { headingOf, isRule } from "./line-kind.ts";

describe("headingOf", () => {
  test("a line starting with one # is a level 1 heading with the rest as text", () => {
    expect(headingOf("# Title")).toStrictEqual({ level: 1, text: "Title" });
  });

  test("six # is the highest level, a heading", () => {
    expect(headingOf("###### Six")).toStrictEqual({ level: 6, text: "Six" });
  });

  test("seven # is not a heading", () => {
    expect(headingOf("####### Seven")).toStrictEqual(undefined);
  });

  test("up to 3 leading spaces are allowed before the #", () => {
    expect(headingOf("   # Three")).toStrictEqual({ level: 1, text: "Three" });
  });

  test("4 leading spaces are not a heading", () => {
    expect(headingOf("    # Four")).toStrictEqual(undefined);
  });

  test("a leading tab is not a heading", () => {
    expect(headingOf("\t# Tab")).toStrictEqual(undefined);
  });

  test("a tab after the # run starts the text", () => {
    expect(headingOf("#\tTabbed")).toStrictEqual({ level: 1, text: "Tabbed" });
  });

  test("a bare # at the end of the line is a level 1 heading with empty text", () => {
    expect(headingOf("#")).toStrictEqual({ level: 1, text: "" });
  });

  test("a bare ## at the end of the line is a level 2 heading with empty text", () => {
    expect(headingOf("##")).toStrictEqual({ level: 2, text: "" });
  });

  test("#tag is not a heading", () => {
    expect(headingOf("#tag")).toStrictEqual(undefined);
  });

  test("the text is trimmed", () => {
    expect(headingOf("#   Padded   ")).toStrictEqual({ level: 1, text: "Padded" });
  });

  test("a closing run of # preceded by a space is removed", () => {
    expect(headingOf("## Steps ##")).toStrictEqual({ level: 2, text: "Steps" });
  });

  test("a closing run of any length is removed, and trailing spaces are trimmed first", () => {
    expect(headingOf("## Steps ###  ")).toStrictEqual({ level: 2, text: "Steps" });
  });

  test("a closing run with no space before it is not removed", () => {
    expect(headingOf("## Steps##")).toStrictEqual({ level: 2, text: "Steps##" });
  });

  test("only a closing run at the end of the text is removed", () => {
    expect(headingOf("# A #B")).toStrictEqual({ level: 1, text: "A #B" });
  });
});

describe("isRule", () => {
  test("three hyphens are a thematic break", () => {
    expect(isRule("---")).toStrictEqual(true);
  });

  test("two hyphens are not a thematic break", () => {
    expect(isRule("--")).toStrictEqual(false);
  });

  test("more than three of the same character is a thematic break", () => {
    expect(isRule("----")).toStrictEqual(true);
  });

  test("up to 3 leading spaces are allowed", () => {
    expect(isRule("   ***")).toStrictEqual(true);
  });

  test("4 leading spaces are not allowed", () => {
    expect(isRule("    ***")).toStrictEqual(false);
  });

  test("a trailing space is allowed", () => {
    expect(isRule("___ ")).toStrictEqual(true);
  });

  test("mixed characters are not a thematic break", () => {
    expect(isRule("-*-")).toStrictEqual(false);
  });

  test("spaces between the characters are allowed", () => {
    expect(isRule("* * *")).toStrictEqual(true);
  });

  test("tabs between and after the characters are allowed", () => {
    expect(isRule("-\t-\t-\t")).toStrictEqual(true);
  });

  test("a leading tab is not allowed", () => {
    expect(isRule("\t---")).toStrictEqual(false);
  });

  test("any other non-space text on the line is not allowed", () => {
    expect(isRule("--- x")).toStrictEqual(false);
  });

  test("an empty line is not a thematic break", () => {
    expect(isRule("")).toStrictEqual(false);
  });

  test("+ is not one of the break characters", () => {
    expect(isRule("+++")).toStrictEqual(false);
  });
});
