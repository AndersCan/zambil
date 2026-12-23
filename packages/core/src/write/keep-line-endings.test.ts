import { describe, expect, test } from "vite-plus/test";
import { keepLineEndings } from "./keep-line-endings.ts";

describe("keepLineEndings", () => {
  test.each([
    {
      name: "a changed line keeps the ending of the line it replaces",
      before: "one\ntwo\r\nthree\r\n",
      after: "one\nnew\nthree\n",
      kept: "one\nnew\r\nthree\r\n",
    },
    {
      name: "an added line takes the ending of the line above it",
      before: "one\ntwo\r\nthree\n",
      after: "one\ntwo\nadded\nmore\nthree\n",
      kept: "one\ntwo\r\nadded\r\nmore\r\nthree\n",
    },
    {
      name: "a line added at the start takes the ending of the line below it",
      before: "one\r\ntwo\n",
      after: "added\none\ntwo\n",
      kept: "added\r\none\r\ntwo\n",
    },
    {
      name: "a removed line takes its own ending with it",
      before: "one\r\ntwo\nthree\r\nfour\n",
      after: "one\nthree\nfour\n",
      kept: "one\r\nthree\r\nfour\n",
    },
    {
      name: "a line after an old last line with no line break ends that line as the one above it",
      before: "one\ntwo\r\nthree",
      after: "one\ntwo\nthree\nfour",
      kept: "one\ntwo\r\nthree\r\nfour",
    },
    {
      name: "a text with one kind of ending gives it to every line",
      before: "one\r\ntwo\r\n",
      after: "new\ntext\r\nhere\n",
      kept: "new\r\ntext\r\nhere\r\n",
    },
    {
      name: "a text with no line break before gets LF",
      before: "",
      after: "one\r\ntwo\n",
      kept: "one\ntwo\n",
    },
  ])("$name", ({ before, after, kept }) => {
    expect(keepLineEndings(after, { before })).toBe(kept);
  });
});
