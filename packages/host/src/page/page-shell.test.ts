import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";

describe("pageShell reload branch", () => {
  it("writes the reload script as one exact inline script element when reload is true", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    expect(html).toMatch(
      /<\/div><\/div>\n<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(performance\.now\(\) > 5000\) url\.searchParams\.delete\("saved"\); location\.replace\(url\); \};<\/script>\n<\/body>/,
    );
  });

  it("ends the layout directly before body close when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", sidebar: "", reload: false });
    expect(html).toMatch(/<\/div><\/div>\n<\/body>\n<\/html>$/);
  });
});

describe("pageShell escaping", () => {
  it("escapes the title in both the title element and the h1", () => {
    const html = pageShell("A & <b>", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>A &amp; &lt;b&gt;<\/title>/);
    expect(html).toMatch(/<h1>A &amp; &lt;b&gt;<\/h1>/);
  });

  it("escapes an existing entity in the title rather than reading it as markup", () => {
    const html = pageShell("&lt;x&gt;", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>&amp;lt;x&amp;gt;<\/title>/);
  });

  it("escapes quotes in the title", () => {
    const html = pageShell(`"q" 'a'`, { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>&quot;q&quot; &#39;a&#39;<\/title>/);
  });

  it("inserts the body and sidebar verbatim, without escaping", () => {
    const html = pageShell("Notes", {
      body: "<b>x</b>",
      sidebar: "<i>y</i>",
      reload: false,
    });
    expect(html).toMatch(
      /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a><i>y<\/i><\/aside>/,
    );
    expect(html).toMatch(/<main><b>x<\/b><\/main>/);
  });

  it("accepts an empty title, leaving empty title and h1 elements", () => {
    const html = pageShell("", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title><\/title>/);
    expect(html).toMatch(/<h1><\/h1>/);
  });
});

describe("reloadPolicy exact value", () => {
  it("is the policy with the reload script hash", () => {
    expect(reloadPolicy()).toStrictEqual(
      "default-src 'none'; script-src 'sha256-" +
        "r6ITIKQarl9X03AFxy4ZdjVCyRPre8ph0X+C+PfnSNU=" +
        "'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );
  });
});
