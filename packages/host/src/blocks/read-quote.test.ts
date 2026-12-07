import { describe, expect, test } from "vite-plus/test";
import { readQuote } from "./read-quote.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(value: string): VisibleLine {
  return { kind: "text", text: value };
}

function code(value: string): VisibleLine {
  return { kind: "code", text: value, fence: "inside" };
}

describe("readQuote", () => {
  test("a quote body joins the stripped lines with newlines", () => {
    expect(readQuote([text("> a"), text("> b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\nb" },
      next: 2,
    });
  });

  test("a single space after > is removed, a second one is kept", () => {
    expect(readQuote([text(">  two")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: " two" },
      next: 1,
    });
  });

  test("a > with no space after it keeps the rest of the line", () => {
    expect(readQuote([text(">text")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "text" },
      next: 1,
    });
  });

  test("a bare > line gives an empty line in the body", () => {
    expect(readQuote([text("> a"), text(">"), text("> b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\n\nb" },
      next: 3,
    });
  });

  test("the block starts at options.start and next is the index after it", () => {
    expect(readQuote([text("x"), text("> a"), text("> b"), text("c")], { start: 1 })).toStrictEqual(
      {
        block: { kind: "quote", body: "a\nb" },
        next: 3,
      },
    );
  });

  test("the block ends at a text line without >", () => {
    expect(readQuote([text("> a"), text("b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("the block ends at a code line even when it starts with >", () => {
    expect(readQuote([text("> a"), code("> x")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("a line indented by four spaces ends the block", () => {
    expect(readQuote([text("> a"), text("    > b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a" },
      next: 1,
    });
  });

  test("a line with one to three leading spaces continues the block", () => {
    expect(readQuote([text("> a"), text("  > b")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\nb" },
      next: 2,
    });
  });

  test("a line with four leading spaces is not a quote, so the result is undefined", () => {
    expect(readQuote([text("    > a")], { start: 0 })).toStrictEqual(undefined);
  });

  test("a code line is not a quote, so the result is undefined", () => {
    expect(readQuote([code("> x")], { start: 0 })).toStrictEqual(undefined);
  });

  test("a plain text line is not a quote, so the result is undefined", () => {
    expect(readQuote([text("plain")], { start: 0 })).toStrictEqual(undefined);
  });

  test("a start past the last line is not a quote, so the result is undefined", () => {
    expect(readQuote([text("> a")], { start: 1 })).toStrictEqual(undefined);
  });

  test("an empty list of lines is not a quote, so the result is undefined", () => {
    expect(readQuote([], { start: 0 })).toStrictEqual(undefined);
  });

  test("a callout with no title takes its title from its type", () => {
    expect(readQuote([text("> [!note]")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Note", fold: "none", body: "" },
      next: 1,
    });
  });

  test("a callout type is lowercased and its default title is capitalized", () => {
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

  test("- after the type folds closed, + folds open, and the title follows the sign", () => {
    expect(readQuote([text("> [!note]-")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Note", fold: "closed", body: "" },
      next: 1,
    });
    expect(readQuote([text("> [!note]+ Tip")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "note", title: "Tip", fold: "open", body: "" },
      next: 1,
    });
    expect(readQuote([text("> [!tip]-Hint")], { start: 0 })).toStrictEqual({
      block: { kind: "callout", type: "tip", title: "Hint", fold: "closed", body: "" },
      next: 1,
    });
  });

  test("a callout body is the other stripped lines joined with newlines, bare lines included", () => {
    expect(
      readQuote([text("> [!note] T"), text("> one"), text(">"), text("> two")], { start: 0 }),
    ).toStrictEqual({
      block: { kind: "callout", type: "note", title: "T", fold: "none", body: "one\n\ntwo" },
      next: 4,
    });
  });

  test("only the first stripped line is checked for [!type]", () => {
    expect(readQuote([text("> a"), text("> [!note]")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "a\n[!note]" },
      next: 2,
    });
  });

  test("a first line with [! and no closing ] is a quote", () => {
    expect(readQuote([text("> [!note")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "[!note" },
      next: 1,
    });
  });

  test("an empty [!] is a quote, since a callout needs a type", () => {
    expect(readQuote([text("> [!]")], { start: 0 })).toStrictEqual({
      block: { kind: "quote", body: "[!]" },
      next: 1,
    });
  });
});
