import { describe, expect, test } from "vite-plus/test";
import { listMarkerOf } from "./list-marker.ts";

describe("listMarkerOf contract", () => {
  test("unordered '-' marker has number 1", () => {
    expect(listMarkerOf("- a")).toStrictEqual({ indent: 0, ordered: false, number: 1, rest: "a" });
  });

  test("unordered '*' marker has number 1", () => {
    expect(listMarkerOf("* a")).toStrictEqual({ indent: 0, ordered: false, number: 1, rest: "a" });
  });

  test("unordered '+' marker has number 1", () => {
    expect(listMarkerOf("+ a")).toStrictEqual({ indent: 0, ordered: false, number: 1, rest: "a" });
  });

  test("ordered marker with '.' takes its digits as number", () => {
    expect(listMarkerOf("3. a")).toStrictEqual({ indent: 0, ordered: true, number: 3, rest: "a" });
  });

  test("ordered marker with ')' takes its digits as number", () => {
    expect(listMarkerOf("3) a")).toStrictEqual({ indent: 0, ordered: true, number: 3, rest: "a" });
  });

  test("leading zeros count toward the value", () => {
    expect(listMarkerOf("007. a")).toStrictEqual({
      indent: 0,
      ordered: true,
      number: 7,
      rest: "a",
    });
  });

  test("a single digit 0 is a valid ordered number", () => {
    expect(listMarkerOf("0. a")).toStrictEqual({ indent: 0, ordered: true, number: 0, rest: "a" });
  });

  test("boundary: nine digits is the largest accepted marker", () => {
    expect(listMarkerOf("123456789. a")).toStrictEqual({
      indent: 0,
      ordered: true,
      number: 123456789,
      rest: "a",
    });
  });

  test("boundary: ten digits is not a marker", () => {
    expect(listMarkerOf("1234567890. a")).toStrictEqual(undefined);
  });

  test("each leading space counts 1 toward indent", () => {
    expect(listMarkerOf("  - a")).toStrictEqual({
      indent: 2,
      ordered: false,
      number: 1,
      rest: "a",
    });
  });

  test("a leading tab counts 4 toward indent", () => {
    expect(listMarkerOf("\t- a")).toStrictEqual({
      indent: 4,
      ordered: false,
      number: 1,
      rest: "a",
    });
  });

  test("mixed leading spaces and tabs add up: space, tab, space, tab is 10", () => {
    expect(listMarkerOf(" \t \t- a")).toStrictEqual({
      indent: 10,
      ordered: false,
      number: 1,
      rest: "a",
    });
  });

  test("a tab after the marker is the one separator and is not kept in rest", () => {
    expect(listMarkerOf("-\ta")).toStrictEqual({ indent: 0, ordered: false, number: 1, rest: "a" });
  });

  test("only one space after the marker is consumed; further spaces stay in rest", () => {
    expect(listMarkerOf("-  a")).toStrictEqual({
      indent: 0,
      ordered: false,
      number: 1,
      rest: " a",
    });
  });

  test("a marker at the end of the line has empty rest", () => {
    expect(listMarkerOf("-")).toStrictEqual({ indent: 0, ordered: false, number: 1, rest: "" });
  });

  test("an ordered marker at the end of the line has empty rest", () => {
    expect(listMarkerOf("2.")).toStrictEqual({ indent: 0, ordered: true, number: 2, rest: "" });
  });

  test("rest is kept as written, including inner tabs and trailing spaces", () => {
    expect(listMarkerOf("- a\tb  ")).toStrictEqual({
      indent: 0,
      ordered: false,
      number: 1,
      rest: "a\tb  ",
    });
  });

  test("rest is not re-parsed: a second marker character stays as text", () => {
    expect(listMarkerOf("- - a")).toStrictEqual({
      indent: 0,
      ordered: false,
      number: 1,
      rest: "- a",
    });
  });

  test("rest of an ordered marker can itself start with a marker", () => {
    expect(listMarkerOf("1. - a")).toStrictEqual({
      indent: 0,
      ordered: true,
      number: 1,
      rest: "- a",
    });
  });

  test("indent, ordered marker and number combine with a leading tab", () => {
    expect(listMarkerOf("\t2) x")).toStrictEqual({
      indent: 4,
      ordered: true,
      number: 2,
      rest: "x",
    });
  });

  test("error: unordered marker with no space or tab after it is not a marker", () => {
    expect(listMarkerOf("-a")).toStrictEqual(undefined);
  });

  test("error: ordered marker with no space or tab after it is not a marker", () => {
    expect(listMarkerOf("1.a")).toStrictEqual(undefined);
  });

  test("error: digits followed by something other than '.' or ')' is not a marker", () => {
    expect(listMarkerOf("1.5 a")).toStrictEqual(undefined);
  });

  test("error: digits followed by another punctuation mark is not a marker", () => {
    expect(listMarkerOf("1: a")).toStrictEqual(undefined);
  });

  test("error: a line with no marker character after the indent is not a marker", () => {
    expect(listMarkerOf("a - b")).toStrictEqual(undefined);
  });

  test("error: an empty line is not a marker", () => {
    expect(listMarkerOf("")).toStrictEqual(undefined);
  });

  test("error: a line of only spaces and tabs is not a marker", () => {
    expect(listMarkerOf("  \t ")).toStrictEqual(undefined);
  });
});
