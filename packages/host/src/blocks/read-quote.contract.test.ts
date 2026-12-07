import { describe, expect, test } from "vite-plus/test";
import { readQuote } from "./read-quote.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(value: string): VisibleLine {
  return { kind: "text", text: value };
}

function code(value: string): VisibleLine {
  return { kind: "code", text: value, fence: "inside" };
}

describe("readQuote contract", () => {
  test("a code line starting with > is not a quote, so the result is undefined", () => {
    expect(readQuote([code("> x")], { start: 0 })).toStrictEqual(undefined);
  });

  test("a text line without > is not a quote, so the result is undefined", () => {
    expect(readQuote([text("plain")], { start: 0 })).toStrictEqual(undefined);
  });

  test("three leading spaces before > are allowed", () => {
    expect(readQuote([text("   > a")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("four leading spaces before > are not allowed, so the result is undefined", () => {
    expect(readQuote([text("    > a")], { start: 0 })).toStrictEqual(undefined);
  });

  test("the block continues over following > lines and ends at the first other text line", () => {
    expect(readQuote([text("> a"), text("> b"), text("c")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\nb" },
      next: 2,
    });
  });

  test("the block ends at a code line that starts with >", () => {
    expect(readQuote([text("> a"), code("> x")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("a following line with up to three leading spaces continues the block", () => {
    expect(readQuote([text("> a"), text("  > b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\nb" },
      next: 2,
    });
  });

  test("a following line with four leading spaces ends the block", () => {
    expect(readQuote([text("> a"), text("    > b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("only one space after > is removed", () => {
    expect(readQuote([text(">  two")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: " two" },
      next: 1,
    });
  });

  test("a > with no space after it is stripped to the rest of the line", () => {
    expect(readQuote([text(">text")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "text" },
      next: 1,
    });
  });

  test("a bare > line contributes an empty line to the body", () => {
    expect(readQuote([text("> a"), text(">"), text("> b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\n\nb" },
      next: 3,
    });
  });

  test("the block is read from lines[start], and next is the index after the block", () => {
    expect(readQuote([text("x"), text("> a"), text("> b")], { start: 1 })).toStrictEqual({
      block: { kind: "quote", body: "a\nb" },
      next: 3,
    });
  });

  test("a callout with no title and no body takes its title from its type", () => {
    expect(readQuote([text("> [!note]")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Note", fold: "none", body: "" },
      next: 1,
    });
  });

  test("a callout type is lowercased and its default title has an uppercased first letter", () => {
    expect(readQuote([text("> [!WARNING]")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "warning", title: "Warning", fold: "none", body: "" },
      next: 1,
    });
  });

  test("a callout title is the rest of the first line, trimmed, with inner spaces kept", () => {
    expect(readQuote([text("> [!note] Read  this  ")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Read  this", fold: "none", body: "" },
      next: 1,
    });
  });

  test("a - sign after the type folds the callout closed", () => {
    expect(readQuote([text("> [!note]-")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Note", fold: "closed", body: "" },
      next: 1,
    });
  });

  test("a + sign after the type folds the callout open, and the title follows it", () => {
    expect(readQuote([text("> [!note]+ Tip")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Tip", fold: "open", body: "" },
      next: 1,
    });
  });

  test("a - sign directly followed by a title gives fold closed and that title", () => {
    expect(readQuote([text("> [!tip]-Hint")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "tip", title: "Hint", fold: "closed", body: "" },
      next: 1,
    });
  });

  test("the callout body is the other stripped lines joined with a newline, bare lines included", () => {
    expect(
      readQuote([text("> [!note] T"), text("> one"), text(">"), text("> two")], { start: 0 }),
    ).toStrictEqual({
      block: { kind: "callout", type: "note", title: "T", fold: "none", body: "one\n\ntwo" },
      next: 4,
    });
  });

  test("only the first stripped line is checked for [!type]; a later one leaves a quote", () => {
    expect(readQuote([text("> a"), text("> [!note]")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\n[!note]" },
      next: 2,
    });
  });

  test("a first line with [! but no closing ] is a quote", () => {
    expect(readQuote([text("> [!note")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "[!note" },
      next: 1,
    });
  });

  test("leading spaces before > are stripped before the callout check", () => {
    expect(readQuote([text("  > [!note]")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Note", fold: "none", body: "" },
      next: 1,
    });
  });
});
