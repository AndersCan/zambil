import { describe, expect, test } from "vite-plus/test";
import { parseSaveForm } from "./parse-save-form.ts";

describe("parseSaveForm extra cases", () => {
  test("an encoded equals sign in a value stays in the value", () => {
    expect(parseSaveForm("text=a%3Db&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "a=b", hash: "h", token: "t" },
    });
  });

  test("a lone CR in text is kept, only CRLF is changed", () => {
    expect(parseSaveForm("text=a%0Db&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "a\rb", hash: "h", token: "t" },
    });
  });

  test("consecutive CRLFs each become LF", () => {
    expect(parseSaveForm("text=%0D%0A%0D%0A&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "\n\n", hash: "h", token: "t" },
    });
  });

  test("a body with a missing token and no text reports the text first", () => {
    expect(parseSaveForm("hash=h")).toStrictEqual({ ok: false, error: "missing text" });
  });
});
