import { describe, expect, test } from "vite-plus/test";
import { renderEmphasis } from "./render-emphasis.ts";

describe("renderEmphasis contract", () => {
  // Bullet 1: marker mapping
  test("** pair becomes strong", () => {
    expect(renderEmphasis("**x**")).toEqual("<strong>x</strong>");
  });

  test("__ pair becomes strong", () => {
    expect(renderEmphasis("__x__")).toEqual("<strong>x</strong>");
  });

  test("* pair becomes em", () => {
    expect(renderEmphasis("*x*")).toEqual("<em>x</em>");
  });

  test("_ pair becomes em", () => {
    expect(renderEmphasis("_x_")).toEqual("<em>x</em>");
  });

  test("~~ pair becomes del", () => {
    expect(renderEmphasis("~~x~~")).toEqual("<del>x</del>");
  });

  test("== pair becomes mark", () => {
    expect(renderEmphasis("==x==")).toEqual("<mark>x</mark>");
  });

  // Bullet 2: text between a pair is not empty and does not start or end with space or tab
  test("empty text between a pair does not pair", () => {
    expect(renderEmphasis("~~~~")).toEqual("~~~~");
  });

  test("leading space inside a pair does not pair", () => {
    expect(renderEmphasis("~~ x~~")).toEqual("~~ x~~");
  });

  test("trailing space inside a pair does not pair", () => {
    expect(renderEmphasis("~~x ~~")).toEqual("~~x ~~");
  });

  test("leading tab inside a pair does not pair", () => {
    expect(renderEmphasis("==\tx==")).toEqual("==\tx==");
  });

  test("trailing tab inside a pair does not pair", () => {
    expect(renderEmphasis("==x\t==")).toEqual("==x\t==");
  });

  test("space inside the text, not at its edges, is allowed", () => {
    expect(renderEmphasis("~~a b~~")).toEqual("<del>a b</del>");
  });

  // Bullet 3: _ and __ pairs need a non-letter, non-digit before the opening and after the closing
  test("_ inside snake_case_name does not pair", () => {
    expect(renderEmphasis("snake_case_name")).toEqual("snake_case_name");
  });

  test("__ pair at the start and end of the text pairs", () => {
    expect(renderEmphasis("__init__")).toEqual("<strong>init</strong>");
  });

  test("_ pair followed by a letter does not pair", () => {
    expect(renderEmphasis("_a_b")).toEqual("_a_b");
  });

  test("_ pair preceded by a digit does not pair", () => {
    expect(renderEmphasis("2_x_3")).toEqual("2_x_3");
  });

  // Bullet 4: * has no boundary rule
  test("* pair between letters still pairs", () => {
    expect(renderEmphasis("a*b*c")).toEqual("a<em>b</em>c");
  });

  // Bullet 5: pass order, with the example from the contract
  test("** pass runs before * pass", () => {
    expect(renderEmphasis("**a *b* c**")).toEqual("<strong>a <em>b</em> c</strong>");
  });

  // Bullet 5 and 6: each pass works on the output of the one before
  test("* pass sees the strong tags produced by the ** pass", () => {
    expect(renderEmphasis("*a **b** c*")).toEqual("<em>a <strong>b</strong> c</em>");
  });

  // Bullet 6: within a pass, leftmost opening pairs with the nearest closing after it
  test("leftmost opening pairs with nearest closing", () => {
    expect(renderEmphasis("~~a~~b~~c~~")).toEqual("<del>a</del>b<del>c</del>");
  });

  // Bullet 7: a marker with no pair stays as text
  test("unpaired opening ** stays as text", () => {
    expect(renderEmphasis("**a")).toEqual("**a");
  });

  test("unpaired ~~ between spaces stays as text", () => {
    expect(renderEmphasis("a ~~ b")).toEqual("a ~~ b");
  });
});
