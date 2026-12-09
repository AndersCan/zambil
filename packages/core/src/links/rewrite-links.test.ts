import { describe, expect, test } from "vite-plus/test";
import { rewriteLinks } from "./rewrite-links.ts";

const renamed = { from: "Deploy Notes", to: "Release Notes" };

describe("rewriteLinks: splicing", () => {
  test("a text with no links is returned as the same value", () => {
    const text = "Plain text only.";
    expect(rewriteLinks(text, renamed)).toBe(text);
  });

  test("an empty text stays empty", () => {
    expect(rewriteLinks("", renamed)).toEqual("");
  });

  test("a rewritten link does not shift the links before it", () => {
    const text = "[[Other]] [[Deploy Notes]] [[Deploy Notes#a]] end";
    expect(rewriteLinks(text, renamed)).toEqual(
      "[[Other]] [[Release Notes]] [[Release Notes#a]] end",
    );
  });

  test("a link with a longer name than the new one is rewritten without losing text after it", () => {
    const text = "[[Deploy Notes]]!";
    expect(rewriteLinks(text, { from: "Deploy Notes", to: "X" })).toEqual("[[X]]!");
  });
});

describe("rewriteLinks: the name as written", () => {
  test("a .md ending in any case is removed from the name and kept after it", () => {
    expect(rewriteLinks("[[ops/Deploy Notes.Md#Steps]]", renamed)).toEqual(
      "[[ops/Release Notes.Md#Steps]]",
    );
  });

  test("spaces inside an embed are kept on both sides of the name", () => {
    expect(rewriteLinks("![[  Deploy Notes  |x]]", renamed)).toEqual("![[  Release Notes  |x]]");
  });

  test("a display text after an escaped pipe is kept", () => {
    expect(rewriteLinks("[[Deploy Notes\\|a|b]]", renamed)).toEqual("[[Release Notes\\|a|b]]");
  });

  test("a link whose name is only the old name plus a heading keeps the heading", () => {
    expect(rewriteLinks("[[Deploy Notes#Steps#Build]]", renamed)).toEqual(
      "[[Release Notes#Steps#Build]]",
    );
  });
});

describe("rewriteLinks: matching", () => {
  test("a link to the new name is not changed", () => {
    expect(rewriteLinks("[[Release Notes]]", renamed)).toEqual("[[Release Notes]]");
  });

  test("a link to the old name with a block reference and display text keeps both", () => {
    expect(rewriteLinks("[[Deploy Notes#^id|here]]", renamed)).toEqual(
      "[[Release Notes#^id|here]]",
    );
  });

  test("a link to a note that shares only a prefix of the name is not changed", () => {
    expect(rewriteLinks("[[Deploy]]", renamed)).toEqual("[[Deploy]]");
  });
});
