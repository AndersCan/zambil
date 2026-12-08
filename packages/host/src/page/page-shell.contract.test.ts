import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";
import { createHash } from "node:crypto";
import { pageStyle } from "./page-style.ts";

const reloadScriptHashPattern = /^'sha256-[A-Za-z0-9+/]+=*'$/;

interface DirectiveTokensOptions {
  directiveName: string;
}

function directiveTokens(policy: string, options: DirectiveTokensOptions): string[] | undefined {
  const parts = policy.split(";");
  const trimmedParts = parts.map((part) => part.trim());
  let found: string | undefined;
  for (const part of trimmedParts) {
    if (part.split(/\s+/)[0] === options.directiveName) {
      found = part;
      break;
    }
  }
  return found === undefined ? undefined : found.split(/\s+/).slice(1);
}

function inlineScriptText(html: string): string {
  return /<script[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
}

function sha256Source(scriptText: string): string {
  const digest = createHash("sha256").update(scriptText).digest("base64");
  return `'sha256-${digest}'`;
}

describe("pageShell", () => {
  it("escapes the title inside the title element, so no raw markup or ampersand remains", () => {
    const html = pageShell('Ann <b> "q" & r', { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>(?:[^<&"]|&[#a-zA-Z0-9]+;)*<\/title>/);
  });

  it("puts a brand link to / in the sidebar, before the given sidebar HTML", () => {
    const html = pageShell("Notes", { body: "", sidebar: "<nav>T</nav>", reload: false });
    expect(html).toMatch(
      /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a><nav>T<\/nav><\/aside>/,
    );
  });

  it("puts the escaped title in the h1 inside the header", () => {
    const html = pageShell("A & B", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<header><h1>A &amp; B<\/h1><\/header>/);
  });

  it("places the body HTML verbatim inside main", () => {
    const html = pageShell("Notes", { body: "<p>Hello note</p>", sidebar: "", reload: false });
    expect(html).toMatch(/<main[^>]*>[\s\S]*<p>Hello note<\/p>[\s\S]*<\/main>/);
  });

  it("includes pageStyle in the page", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: false });
    expect(html.indexOf(pageStyle)).not.toBe(-1);
  });

  it("carries reloadPolicy as the page content security policy", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    expect(html.indexOf(reloadPolicy())).not.toBe(-1);
  });

  it("includes a reload script whose sha256 the policy allows when reload is true", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    const scriptText = inlineScriptText(html);
    expect(html).toMatch(/<script[^>]*>[\s\S]*\/events[\s\S]*<\/script>/);
    expect(reloadPolicy()).toMatch(new RegExp(sha256Source(scriptText).replace(/[+/=]/g, "\\$&")));
  });

  it("includes no script tag when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", sidebar: "", reload: false });
    expect(html).not.toMatch(/<script/i);
  });
});

const reloadScriptText =
  'new EventSource("/events").onmessage = () => { const url = new URL(location.href); if (url.searchParams.get("saved") === "1" && performance.now() < 5000) url.searchParams.set("saved", "2"); else url.searchParams.delete("saved"); location.replace(url); };';

describe("pageShell whole result", () => {
  it("joins the head, layout and reload script lines when reload is true", () => {
    const html = pageShell("Notes", {
      body: "<p>a & <i>b</i></p>",
      sidebar: "<nav>T & U</nav>",
      reload: true,
    });
    expect(html).toStrictEqual(
      [
        "<!DOCTYPE html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        `<meta http-equiv="Content-Security-Policy" content="${reloadPolicy()}">`,
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>Notes</title>",
        `<style>${pageStyle}</style>`,
        "</head>",
        "<body>",
        '<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a><nav>T & U</nav></aside><div class="content"><header><h1>Notes</h1></header><main><p>a & <i>b</i></p></main></div></div>',
        `<script>${reloadScriptText}</script>`,
        "</body>",
        "</html>",
      ].join("\n"),
    );
  });

  it("has no script line and empty main and sidebar when reload is false and the inputs are empty", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: false });
    expect(html).toStrictEqual(
      [
        "<!DOCTYPE html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        `<meta http-equiv="Content-Security-Policy" content="${reloadPolicy()}">`,
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>Notes</title>",
        `<style>${pageStyle}</style>`,
        "</head>",
        "<body>",
        '<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a></aside><div class="content"><header><h1>Notes</h1></header><main></main></div></div>',
        "</body>",
        "</html>",
      ].join("\n"),
    );
  });
});

describe("reloadPolicy", () => {
  it("sets default-src to none only", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "default-src" })).toStrictEqual([
      "'none'",
    ]);
  });

  it("allows the reload script only by a single sha256 source in script-src", () => {
    const tokens = directiveTokens(reloadPolicy(), { directiveName: "script-src" });
    expect(tokens).toHaveLength(1);
    expect(tokens?.[0]).toMatch(reloadScriptHashPattern);
  });

  it("allows inline styles through style-src", () => {
    expect(
      directiveTokens(reloadPolicy(), { directiveName: "style-src" })?.includes("'unsafe-inline'"),
    ).toBe(true);
  });

  it("allows images from this host, https: and data: only", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "img-src" })?.sort()).toStrictEqual([
      "'self'",
      "data:",
      "https:",
    ]);
  });

  it("restricts connect-src to this host", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "connect-src" })).toStrictEqual([
      "'self'",
    ]);
  });

  it("sets base-uri to none", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "base-uri" })).toStrictEqual([
      "'none'",
    ]);
  });

  it("sets form-action to self", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "form-action" })).toStrictEqual([
      "'self'",
    ]);
  });

  it("sets frame-ancestors to none", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "frame-ancestors" })).toStrictEqual([
      "'none'",
    ]);
  });

  it("is exactly the eight directives the contract names, with the reload script's sha256", () => {
    const hash = createHash("sha256").update(reloadScriptText).digest("base64");
    const rawParts = reloadPolicy().split(";");
    const trimmedParts = rawParts.map((part) => part.trim());
    const directives = [...trimmedParts].sort();
    expect(directives).toStrictEqual(
      [
        "base-uri 'none'",
        "connect-src 'self'",
        "default-src 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "img-src 'self' https: data:",
        `script-src 'sha256-${hash}'`,
        "style-src 'unsafe-inline'",
      ].sort(),
    );
  });
});
