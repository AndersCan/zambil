import { describe, expect, test } from "vite-plus/test";
import { headingSlug } from "./heading-slug.ts";

describe("headingSlug", () => {
  test("joins words with one '-' and lowercases them", () => {
    expect(headingSlug("Set Up Now")).toStrictEqual("set-up-now");
  });

  test("keeps non-ASCII letters, lowercased", () => {
    expect(headingSlug("Ünïcode Ελλάδα")).toStrictEqual("ünïcode-ελλάδα");
  });

  test("keeps non-ASCII decimal digits", () => {
    expect(headingSlug("Part ٣")).toStrictEqual("part-٣");
  });

  test("turns a superscript digit, which is not a decimal digit, into '-'", () => {
    expect(headingSlug("x²y")).toStrictEqual("x-y");
  });

  test("keeps an existing inner hyphen and collapses it with neighbours", () => {
    expect(headingSlug("pre-  post")).toStrictEqual("pre-post");
  });

  test("a run of tabs and newlines becomes one '-'", () => {
    expect(headingSlug("a\t\n b")).toStrictEqual("a-b");
  });

  test("trims a leading and trailing hyphen run produced by separators", () => {
    expect(headingSlug("__x__")).toStrictEqual("x");
  });

  test("a single letter or digit is returned as is", () => {
    expect(headingSlug("7")).toStrictEqual("7");
  });

  test("whitespace only becomes the empty string", () => {
    expect(headingSlug(" \t ")).toStrictEqual("");
  });

  test("uses JavaScript lowercasing, so a final sigma becomes 'ς'", () => {
    expect(headingSlug("ΟΔΟΣ")).toStrictEqual("οδος");
  });

  test("a dotted capital I lowercases to 'i' plus a combining mark, which becomes a separator and is trimmed", () => {
    expect(headingSlug("İ")).toStrictEqual("i");
  });
});
