import { describe, expect, test } from "vite-plus/test";
import { formatPreview, type Preview } from "./format-preview.ts";

interface PreviewOptions {
  totalMs: number;
  similarMs: number;
}

function preview(context: string, options: PreviewOptions): Preview {
  return { context, timing: { totalMs: options.totalMs, similarMs: options.similarMs } };
}

describe("formatPreview", () => {
  test("prints the context, an empty line, then the timing line", () => {
    expect(formatPreview(preview("<a/>\n", { totalMs: 12, similarMs: 3 }))).toEqual(
      "<a/>\n\nTook 12 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("adds one newline when the context lacks a trailing newline", () => {
    expect(formatPreview(preview("<a/>", { totalMs: 12, similarMs: 3 }))).toEqual(
      "<a/>\n\nTook 12 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("keeps a context that ends in two newlines as it is", () => {
    expect(formatPreview(preview("<a/>\n\n", { totalMs: 12, similarMs: 3 }))).toEqual(
      "<a/>\n\n\nTook 12 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("prints the nothing-added line for an empty context", () => {
    expect(formatPreview(preview("", { totalMs: 0, similarMs: 0 }))).toEqual(
      "Nothing would be added.\n\nTook 0 ms, 0 ms of it to find similar notes.\n",
    );
  });

  test("keeps a whitespace-only context and gives it a newline", () => {
    expect(formatPreview(preview(" ", { totalMs: 1, similarMs: 1 }))).toEqual(
      " \n\nTook 1 ms, 1 ms of it to find similar notes.\n",
    );
  });

  test("keeps a context that is only one newline", () => {
    expect(formatPreview(preview("\n", { totalMs: 1, similarMs: 1 }))).toEqual(
      "\n\nTook 1 ms, 1 ms of it to find similar notes.\n",
    );
  });

  test("passes a multi-line context through unchanged", () => {
    expect(formatPreview(preview("a\nb", { totalMs: 1, similarMs: 1 }))).toEqual(
      "a\nb\n\nTook 1 ms, 1 ms of it to find similar notes.\n",
    );
  });

  test("rounds each timing on its own with Math.round", () => {
    expect(formatPreview(preview("x", { totalMs: 12.5, similarMs: 3.2 }))).toEqual(
      "x\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
    expect(formatPreview(preview("x", { totalMs: 0.4, similarMs: 0.5 }))).toEqual(
      "x\n\nTook 0 ms, 1 ms of it to find similar notes.\n",
    );
    expect(formatPreview(preview("x", { totalMs: 0.49, similarMs: 0 }))).toEqual(
      "x\n\nTook 0 ms, 0 ms of it to find similar notes.\n",
    );
  });

  test("writes a large whole number as a plain integer", () => {
    expect(formatPreview(preview("x", { totalMs: 1000, similarMs: 0 }))).toEqual(
      "x\n\nTook 1000 ms, 0 ms of it to find similar notes.\n",
    );
  });

  test("puts the total first and the similar-match time second", () => {
    expect(formatPreview(preview("x", { totalMs: 3, similarMs: 12 }))).toEqual(
      "x\n\nTook 3 ms, 12 ms of it to find similar notes.\n",
    );
  });
});
