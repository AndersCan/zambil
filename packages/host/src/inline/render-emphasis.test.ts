import { describe, expect, test } from "vite-plus/test";
import { renderEmphasis } from "./render-emphasis.ts";

describe("renderEmphasis", () => {
  test("wraps a ** pair in strong", () => {
    expect(renderEmphasis("a **b** c")).toEqual("a <strong>b</strong> c");
  });

  test("wraps a * pair in em and keeps the text around it", () => {
    expect(renderEmphasis("x *y* z")).toEqual("x <em>y</em> z");
  });

  test("leaves text with no markers unchanged", () => {
    expect(renderEmphasis("plain &amp; words")).toEqual("plain &amp; words");
  });

  test("returns an empty string for empty input", () => {
    expect(renderEmphasis("")).toEqual("");
  });

  test("leaves a run of four tildes unchanged", () => {
    expect(renderEmphasis("~~~~")).toEqual("~~~~");
  });

  test("leaves a closing marker that is preceded by a space unpaired", () => {
    expect(renderEmphasis("~~a ~~b~~")).toEqual("~~a <del>b</del>");
  });

  test("keeps the text between a pair unchanged, including spaces inside", () => {
    expect(renderEmphasis("==a  b==")).toEqual("<mark>a  b</mark>");
  });

  test("pairs an _ marker that sits at the start and end of the text", () => {
    expect(renderEmphasis("_x_")).toEqual("<em>x</em>");
  });

  test("does not pair a single _ that follows a letter", () => {
    expect(renderEmphasis("a_b_")).toEqual("a_b_");
  });

  test("pairs an _ pair followed by punctuation", () => {
    expect(renderEmphasis("_x_.")).toEqual("<em>x</em>.");
  });

  test("does not pair a * run of two as a single marker", () => {
    expect(renderEmphasis("**a*")).toEqual("**a*");
  });

  test("runs the ~~ pass before the * pass on the same text", () => {
    expect(renderEmphasis("~~*a*~~")).toEqual("<del><em>a</em></del>");
  });

  test("pairs several separate pairs in one run of text", () => {
    expect(renderEmphasis("*a* and *b*")).toEqual("<em>a</em> and <em>b</em>");
  });

  test("wraps a *** pair in em around strong", () => {
    expect(renderEmphasis("***hi***")).toEqual("<em><strong>hi</strong></em>");
  });

  test("wraps a ___ pair in em around strong", () => {
    expect(renderEmphasis("___hi___")).toEqual("<em><strong>hi</strong></em>");
  });

  test("pairs a ** closer that is followed by a * closer", () => {
    expect(renderEmphasis("***a** b*")).toEqual("<em><strong>a</strong> b</em>");
  });

  test("pairs a nested __ inside ** after the ** pass", () => {
    expect(renderEmphasis("**a __b__**")).toEqual("<strong>a <strong>b</strong></strong>");
  });

  test("leaves a stray closing marker as text", () => {
    expect(renderEmphasis("a== b")).toEqual("a== b");
  });
});
