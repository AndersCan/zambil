import { describe, expect, test } from "vite-plus/test";
import { escapeHtml } from "./escape-html.ts";

describe("escapeHtml contract", () => {
  test("replaces & with &amp;", () => {
    expect(escapeHtml("a&b")).toEqual("a&amp;b");
  });

  test("replaces < with &lt;", () => {
    expect(escapeHtml("a<b")).toEqual("a&lt;b");
  });

  test("replaces > with &gt;", () => {
    expect(escapeHtml("a>b")).toEqual("a&gt;b");
  });

  test('replaces " with &quot;', () => {
    expect(escapeHtml('say "hi"')).toEqual("say &quot;hi&quot;");
  });

  test("replaces ' with &#39;", () => {
    expect(escapeHtml("it's")).toEqual("it&#39;s");
  });

  test("runs in one pass: an existing &lt; becomes &amp;lt;", () => {
    expect(escapeHtml("&lt;")).toEqual("&amp;lt;");
  });

  test("replaces all five characters in one string, in order", () => {
    expect(escapeHtml(`&<>"'`)).toEqual("&amp;&lt;&gt;&quot;&#39;");
  });

  test("keeps every other character unchanged", () => {
    const text = "abc XYZ 0-9 !@#$%^*()_+-=[]{};:,./?|\\`~";
    expect(escapeHtml(text)).toEqual(text);
  });

  test("keeps newlines, including CRLF, unchanged", () => {
    expect(escapeHtml("line1\nline2\r\nline3")).toEqual("line1\nline2\r\nline3");
  });

  test("returns an empty string for empty input", () => {
    expect(escapeHtml("")).toEqual("");
  });

  test("keeps non-ASCII characters unchanged", () => {
    expect(escapeHtml("café € 😀")).toEqual("café € 😀");
  });
});
