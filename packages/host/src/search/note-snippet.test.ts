import { describe, expect, test } from "vite-plus/test";
import { noteSnippet, snippetLead, snippetLength } from "./note-snippet.ts";

describe("noteSnippet", () => {
  test("marks the term in a short line and keeps the rest unchanged", () => {
    expect(noteSnippet("Ship the migration", { terms: ["migration"] })).toStrictEqual(
      "Ship the <mark>migration</mark>",
    );
  });

  test("matches case-insensitively and keeps the text's own case", () => {
    expect(noteSnippet("MIGRATION Plan", { terms: ["migration"] })).toStrictEqual(
      "<mark>MIGRATION</mark> Plan",
    );
  });

  test("skips blank lines and finds the term on a later line", () => {
    expect(noteSnippet("\n\n  \nfeedback round", { terms: ["feedback"] })).toStrictEqual(
      "<mark>feedback</mark> round",
    );
  });

  test("returns undefined for a body that is only whitespace", () => {
    expect(noteSnippet("   \n\t\n", { terms: ["plan"] })).toStrictEqual(undefined);
  });

  test("a term containing regex metacharacters matches literally", () => {
    expect(noteSnippet("price (approx) today", { terms: ["(approx)"] })).toStrictEqual(
      "price <mark>(approx)</mark> today",
    );
  });

  test("escapes markup in a short line", () => {
    expect(noteSnippet('say "hi" <migration>', { terms: ["migration"] })).toStrictEqual(
      "say &quot;hi&quot; &lt;<mark>migration</mark>&gt;",
    );
  });

  test("a short line with a match in its middle has no ellipsis", () => {
    const line = "a".repeat(50) + "target" + "b".repeat(50);
    expect(noteSnippet(line, { terms: ["target"] })).toStrictEqual(
      "a".repeat(50) + "<mark>target</mark>" + "b".repeat(50),
    );
  });

  test("marks each separate match in a short line", () => {
    expect(noteSnippet("one two one", { terms: ["one"] })).toStrictEqual(
      "<mark>one</mark> two <mark>one</mark>",
    );
  });

  test("a long line whose first match is near the end is cut so the window ends at the line end", () => {
    const line = "x".repeat(snippetLength) + "migration";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…" + "x".repeat(snippetLength - 9) + "<mark>migration</mark>",
    );
  });

  test("a long line whose only match is at its start has a trailing ellipsis and no leading one", () => {
    const line = "migration" + "y".repeat(snippetLength);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark>" + "y".repeat(snippetLength - 9) + "…",
    );
  });

  test("clips a later match that crosses the window end and drops a later match past it", () => {
    const line =
      "z".repeat(100) + "migration" + "z".repeat(88) + "feedback" + "z".repeat(50) + "migration";
    expect(noteSnippet(line, { terms: ["migration", "feedback"] })).toStrictEqual(
      "…" +
        "z".repeat(snippetLead) +
        "<mark>migration</mark>" +
        "z".repeat(88) +
        "<mark>fee</mark>…",
    );
  });

  test.each(["𐀀", "􏿿"])(
    "moves the start back one when it falls inside the surrogate pair %j",
    (pair) => {
      const line = "a".repeat(10) + pair + "c".repeat(59) + "migration" + "d".repeat(200);
      expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
        "…" + pair + "c".repeat(59) + "<mark>migration</mark>" + "d".repeat(91) + "…",
      );
    },
  );

  test.each(["𐀀", "􏿿"])(
    "moves the end forward one when it falls inside the surrogate pair %j",
    (pair) => {
      const line = "a".repeat(60) + "migration" + "e".repeat(90) + pair + "d".repeat(200);
      expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
        "a".repeat(60) + "<mark>migration</mark>" + "e".repeat(90) + pair + "…",
      );
    },
  );

  test("does not split at a lone low surrogate that follows a plain character", () => {
    const line = "a".repeat(10) + "\uDC00" + "c".repeat(59) + "migration" + "d".repeat(200);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…\uDC00" + "c".repeat(59) + "<mark>migration</mark>" + "d".repeat(91) + "…",
    );
  });

  test("does not split after a lone high surrogate that is followed by a plain character", () => {
    const line = "a".repeat(10) + "\uD800" + "c".repeat(60) + "migration" + "d".repeat(200);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…" + "c".repeat(60) + "<mark>migration</mark>" + "d".repeat(91) + "…",
    );
  });

  test("skips a term match that starts exactly where the window ends", () => {
    const line = "z".repeat(100) + "migration" + "z".repeat(91) + "feedback" + "z".repeat(50);
    expect(noteSnippet(line, { terms: ["migration", "feedback"] })).toStrictEqual(
      "…" + "z".repeat(snippetLead) + "<mark>migration</mark>" + "z".repeat(91) + "…",
    );
  });

  test("a long line whose match is at its very end keeps lead text before it and no trailing ellipsis", () => {
    const line = "migration" + "y".repeat(snippetLength) + "feedback";
    expect(noteSnippet(line, { terms: ["feedback"] })).toStrictEqual(
      "…" + "y".repeat(snippetLength - 8) + "<mark>feedback</mark>",
    );
  });
});
