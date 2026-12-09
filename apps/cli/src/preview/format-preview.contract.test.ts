import { describe, expect, test } from "vite-plus/test";
import { formatPreview, type Preview } from "./format-preview.ts";

interface TimingOptions {
  similarMs: number;
}

function timing(totalMs: number, options: TimingOptions): Preview["timing"] {
  return { totalMs, similarMs: options.similarMs };
}

describe("formatPreview contract", () => {
  test("empty context prints the nothing-added line, then one empty line, then the timing line", () => {
    const preview: Preview = { context: "", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(
      "Nothing would be added.\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("context without a trailing newline gets exactly one newline before the empty line", () => {
    const preview: Preview = { context: "<a/>", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(
      "<a/>\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("context already ending in a newline gets no extra newline", () => {
    const preview: Preview = { context: "<a/>\n", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(
      "<a/>\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("context ending in two newlines is left as it is", () => {
    const preview: Preview = { context: "<a/>\n\n", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(
      "<a/>\n\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("a whitespace-only context is not empty, so it is kept and gets a newline", () => {
    const preview: Preview = { context: " ", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(" \n\nTook 13 ms, 3 ms of it to find similar notes.\n");
  });

  test("a context that is only one newline is left as it is", () => {
    const preview: Preview = { context: "\n", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual("\n\nTook 13 ms, 3 ms of it to find similar notes.\n");
  });

  test("a multi-line context is passed through unchanged apart from the final newline", () => {
    const preview: Preview = { context: "a\nb", timing: timing(12.5, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual(
      "a\nb\n\nTook 13 ms, 3 ms of it to find similar notes.\n",
    );
  });

  test("0.4 rounds to 0 with Math.round", () => {
    const preview: Preview = { context: "x", timing: timing(0.4, { similarMs: 3.2 }) };
    expect(formatPreview(preview)).toEqual("x\n\nTook 0 ms, 3 ms of it to find similar notes.\n");
  });

  test("each number is rounded on its own: 0.5 becomes 1 and 0.49 becomes 0", () => {
    const preview: Preview = { context: "x", timing: timing(0.5, { similarMs: 0.49 }) };
    expect(formatPreview(preview)).toEqual("x\n\nTook 1 ms, 0 ms of it to find similar notes.\n");
  });

  test("a large whole number is written as a plain integer with no separators", () => {
    const preview: Preview = { context: "x", timing: timing(1000, { similarMs: 0 }) };
    expect(formatPreview(preview)).toEqual(
      "x\n\nTook 1000 ms, 0 ms of it to find similar notes.\n",
    );
  });

  test("the total always comes first and the similar-match time second", () => {
    const preview: Preview = { context: "x", timing: timing(3, { similarMs: 12 }) };
    expect(formatPreview(preview)).toEqual("x\n\nTook 3 ms, 12 ms of it to find similar notes.\n");
  });

  test("zero timings on an empty context print zeros", () => {
    const preview: Preview = { context: "", timing: timing(0, { similarMs: 0 }) };
    expect(formatPreview(preview)).toEqual(
      "Nothing would be added.\n\nTook 0 ms, 0 ms of it to find similar notes.\n",
    );
  });
});
