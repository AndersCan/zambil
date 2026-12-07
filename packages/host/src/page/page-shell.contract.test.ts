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
    const html = pageShell('Ann <b> "q" & r', { body: "", reload: false });
    expect(html).toMatch(/<title>(?:[^<&"]|&[#a-zA-Z0-9]+;)*<\/title>/);
  });

  it("puts an h1 linking to / in the page", () => {
    const html = pageShell("Notes", { body: "", reload: false });
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?href=["']\/["'][\s\S]*?<\/h1>/);
  });

  it("places the body HTML verbatim inside main", () => {
    const html = pageShell("Notes", { body: "<p>Hello note</p>", reload: false });
    expect(html).toMatch(/<main[^>]*>[\s\S]*<p>Hello note<\/p>[\s\S]*<\/main>/);
  });

  it("includes pageStyle in the page", () => {
    const html = pageShell("Notes", { body: "", reload: false });
    expect(html.indexOf(pageStyle)).not.toBe(-1);
  });

  it("carries reloadPolicy as the page content security policy", () => {
    const html = pageShell("Notes", { body: "", reload: true });
    expect(html.indexOf(reloadPolicy())).not.toBe(-1);
  });

  it("includes a reload script whose sha256 the policy allows when reload is true", () => {
    const html = pageShell("Notes", { body: "", reload: true });
    const scriptText = inlineScriptText(html);
    expect(html).toMatch(/<script[^>]*>[\s\S]*\/events[\s\S]*<\/script>/);
    expect(reloadPolicy()).toMatch(new RegExp(sha256Source(scriptText).replace(/[+/=]/g, "\\$&")));
  });

  it("includes no script tag when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", reload: false });
    expect(html).not.toMatch(/<script/i);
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

  it("sets form-action to none", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "form-action" })).toStrictEqual([
      "'none'",
    ]);
  });

  it("sets frame-ancestors to none", () => {
    expect(directiveTokens(reloadPolicy(), { directiveName: "frame-ancestors" })).toStrictEqual([
      "'none'",
    ]);
  });
});
