import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";

describe("pageShell reload branch", () => {
  it("writes the reload script as one exact inline script element when reload is true", () => {
    const html = pageShell("Notes", { body: "", reload: true });
    expect(html).toMatch(
      /<\/main>\n<script>new EventSource\("\/events"\)\.onmessage = \(\) => location\.reload\(\);<\/script>\n<\/body>/,
    );
  });

  it("ends the body directly after main when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", reload: false });
    expect(html).toMatch(/<\/main>\n<\/body>\n<\/html>$/);
  });
});

describe("pageShell escaping", () => {
  it("escapes the title in both the title element and the h1 link", () => {
    const html = pageShell("A & <b>", { body: "", reload: false });
    expect(html).toMatch(/<title>A &amp; &lt;b&gt;<\/title>/);
    expect(html).toMatch(/<a href="\/">A &amp; &lt;b&gt;<\/a>/);
  });
});

describe("reloadPolicy exact value", () => {
  it("is the policy with the reload script hash", () => {
    expect(reloadPolicy()).toStrictEqual(
      "default-src 'none'; script-src 'sha256-" +
        "TDfn6tjsEyhyonTdngiX28Xm2LrCCykhG6d3IhGsM8s=" +
        "'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
  });
});
