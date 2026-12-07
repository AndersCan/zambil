import { describe, expect, test } from "vite-plus/test";
import { escapeHtml } from "./escape-html.ts";

describe("escapeHtml", () => {
  test("escapes every special character in a mixed string", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toEqual(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;",
    );
  });

  test("escapes repeated special characters each time they occur", () => {
    expect(escapeHtml("<<>>&&")).toEqual("&lt;&lt;&gt;&gt;&amp;&amp;");
  });

  test("leaves text with no special characters unchanged", () => {
    expect(escapeHtml("plain words")).toEqual("plain words");
  });

  test("does not double-escape when the input is escaped twice in sequence", () => {
    expect(escapeHtml("&")).toEqual("&amp;");
    expect(escapeHtml(escapeHtml("&"))).toEqual("&amp;amp;");
  });

  test("keeps whitespace other than the special characters, tabs included", () => {
    expect(escapeHtml("a\tb  c")).toEqual("a\tb  c");
  });
});
