import { describe, expect, test } from "vite-plus/test";
import { parseSaveForm } from "./parse-save-form.ts";

describe("parseSaveForm", () => {
  test("reads text, hash and token from the form body", () => {
    expect(parseSaveForm("text=hello&hash=abc&token=tok")).toStrictEqual({
      ok: true,
      value: { text: "hello", hash: "abc", token: "tok" },
    });
  });

  test("a repeated field takes its first value", () => {
    expect(parseSaveForm("text=first&text=second&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "first", hash: "h", token: "t" },
    });
  });

  test("fields other than text, hash and token are ignored", () => {
    expect(parseSaveForm("text=x&hash=h&token=t&extra=1")).toStrictEqual({
      ok: true,
      value: { text: "x", hash: "h", token: "t" },
    });
  });

  test("a plus sign in a value is read as a space", () => {
    expect(parseSaveForm("text=a+b&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "a b", hash: "h", token: "t" },
    });
  });

  test("percent escapes in a value are decoded", () => {
    expect(parseSaveForm("text=100%25&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "100%", hash: "h", token: "t" },
    });
  });

  test("empty values are allowed for all three fields", () => {
    expect(parseSaveForm("text=&hash=&token=")).toStrictEqual({
      ok: true,
      value: { text: "", hash: "", token: "" },
    });
  });

  test("each CRLF in text becomes LF", () => {
    expect(parseSaveForm("text=a%0D%0Ab%0D%0A&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "a\nb\n", hash: "h", token: "t" },
    });
  });

  test("a lone LF in text is kept as it is", () => {
    expect(parseSaveForm("text=a%0Ab&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { text: "a\nb", hash: "h", token: "t" },
    });
  });

  test("a CRLF in hash is not changed", () => {
    expect(parseSaveForm("text=x&hash=a%0D%0Ab&token=t")).toStrictEqual({
      ok: true,
      value: { text: "x", hash: "a\r\nb", token: "t" },
    });
  });

  test("a CRLF in token is not changed", () => {
    expect(parseSaveForm("text=x&hash=h&token=a%0D%0Ab")).toStrictEqual({
      ok: true,
      value: { text: "x", hash: "h", token: "a\r\nb" },
    });
  });

  test("a missing text gives the message missing text", () => {
    expect(parseSaveForm("hash=h&token=t")).toStrictEqual({
      ok: false,
      error: "missing text",
    });
  });

  test("with all three missing, text is the one reported", () => {
    expect(parseSaveForm("")).toStrictEqual({ ok: false, error: "missing text" });
  });

  test("a missing hash gives the message missing hash", () => {
    expect(parseSaveForm("text=x&token=t")).toStrictEqual({
      ok: false,
      error: "missing hash",
    });
  });

  test("with hash and token both missing, hash is the one reported", () => {
    expect(parseSaveForm("text=x")).toStrictEqual({ ok: false, error: "missing hash" });
  });

  test("a missing token gives the message missing token", () => {
    expect(parseSaveForm("text=x&hash=h")).toStrictEqual({
      ok: false,
      error: "missing token",
    });
  });

  test("an empty text still counts as present, so a missing hash is reported", () => {
    expect(parseSaveForm("text=&token=t")).toStrictEqual({
      ok: false,
      error: "missing hash",
    });
  });
});
