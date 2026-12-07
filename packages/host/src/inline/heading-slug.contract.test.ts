import { describe, expect, test } from "vite-plus/test";
import { headingSlug } from "./heading-slug.ts";

describe("headingSlug contract", () => {
  test("doc example: 'Set up: Step 2!' becomes 'set-up-step-2'", () => {
    expect(headingSlug("Set up: Step 2!")).toStrictEqual("set-up-step-2");
  });

  test("lowercases ASCII letters", () => {
    expect(headingSlug("HELLO")).toStrictEqual("hello");
  });

  test("lowercases non-ASCII letters and keeps them", () => {
    expect(headingSlug("ÜBER Straße")).toStrictEqual("über-straße");
  });

  test("lowercases non-Latin letters and keeps them", () => {
    expect(headingSlug("Привет мир")).toStrictEqual("привет-мир");
  });

  test("keeps ASCII digits", () => {
    expect(headingSlug("abc123")).toStrictEqual("abc123");
  });

  test("a run of spaces becomes one '-'", () => {
    expect(headingSlug("a   b")).toStrictEqual("a-b");
  });

  test("a mixed run of different non-letter, non-digit characters becomes one '-'", () => {
    expect(headingSlug("a_.: b")).toStrictEqual("a-b");
  });

  test("a run of hyphens becomes one '-', and an inner hyphen is kept", () => {
    expect(headingSlug("a--b")).toStrictEqual("a-b");
    expect(headingSlug("well-known")).toStrictEqual("well-known");
  });

  test("punctuation between digits and letters becomes '-'", () => {
    expect(headingSlug("v10.2")).toStrictEqual("v10-2");
    expect(headingSlug("Step 2")).toStrictEqual("step-2");
  });

  test("leading run of non-letter, non-digit characters is removed", () => {
    expect(headingSlug("  Hello")).toStrictEqual("hello");
    expect(headingSlug("!!!Hi")).toStrictEqual("hi");
  });

  test("trailing run of non-letter, non-digit characters is removed", () => {
    expect(headingSlug("Hi!!!")).toStrictEqual("hi");
  });

  test("leading and trailing '-' are removed", () => {
    expect(headingSlug("-a-")).toStrictEqual("a");
  });

  test("leading and trailing spaces and punctuation with an inner run are both trimmed", () => {
    expect(headingSlug("  Set up: Step 2!  ")).toStrictEqual("set-up-step-2");
  });

  test("input made only of separators becomes the empty string", () => {
    expect(headingSlug("  !!  ")).toStrictEqual("");
  });

  test("empty input becomes the empty string", () => {
    expect(headingSlug("")).toStrictEqual("");
  });

  test("an emoji is not a letter or digit, so it becomes a '-' run", () => {
    expect(headingSlug("a😀b")).toStrictEqual("a-b");
  });

  test("a combining mark is not a letter, so it joins the run that follows it", () => {
    expect(headingSlug("café au lait")).toStrictEqual("cafe-au-lait");
  });
});

/**
 * UNDECIDED: lowercase mapping details ("İ", final "Σ") and whether lowercasing precedes the letter test. UNDECIDED: which categories count as letter or digit (non-ASCII digits, combining marks). UNDECIDED: error behavior, no error variant named.
 */
