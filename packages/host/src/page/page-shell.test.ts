import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";
import { runInNewContext } from "node:vm";

describe("pageShell reload branch", () => {
  it("writes the reload script as one exact inline script element when reload is true", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    expect(html).toMatch(
      /<\/div><\/div>\n<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(url\.searchParams\.get\("saved"\) === "1" && performance\.now\(\) < 5000\) url\.searchParams\.set\("saved", "2"\); else url\.searchParams\.delete\("saved"\); location\.replace\(url\); \};<\/script>\n<\/body>/,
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
        "GJ+2R/ILwHjPMpCA6Oe9H8QDl2M/rAhic+dCZAUKnsg=" +
        "'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );
  });
});

describe("reload script notice rule", () => {
  /** A stand-in for the browser's EventSource: the script sets its `onmessage`. */
  interface StubSource {
    onmessage?: () => void;
  }

  /** When the reload event fires, measured from the page load. */
  interface RunReloadOptions {
    now: number;
  }

  /** Runs the page's reload script at `startUrl`, fires one change event, and returns the next address. */
  function runReload(startUrl: string, options: RunReloadOptions): string {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    const match = /<script>([\s\S]*?)<\/script>/.exec(html);
    if (match?.[1] === undefined) throw new Error("no reload script");
    let current = startUrl;
    const sources: StubSource[] = [];
    function EventSource(this: StubSource): void {
      sources.push(this);
    }
    const location = {
      get href(): string {
        return current;
      },
      replace: (next: URL) => {
        current = next.toString();
      },
    };
    runInNewContext(match[1], {
      EventSource,
      URL,
      location,
      performance: { now: () => options.now },
    });
    sources[0]?.onmessage?.();
    return current;
  }

  it("turns saved=1 into saved=2 within 5 s of load", () => {
    expect(runReload("http://h/n.md?saved=1", { now: 2000 })).toBe("http://h/n.md?saved=2");
  });

  it("drops saved=2 on a later change", () => {
    expect(runReload("http://h/n.md?saved=2", { now: 2000 })).toBe("http://h/n.md");
  });

  it("drops saved=1 after 5 s", () => {
    expect(runReload("http://h/n.md?saved=1", { now: 6000 })).toBe("http://h/n.md");
  });
});
