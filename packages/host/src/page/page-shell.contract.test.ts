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

function reloadScriptOf(html: string): string {
  return /<script>(let usedToastTimer;[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
}

function keyScriptOf(html: string): string {
  return /<script>(\{ const box[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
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
      /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a><a class="playground-link" href="\/playground">Playground<\/a><a class="stats-link" href="\/stats">Stats<\/a><nav>T<\/nav><\/aside>/,
    );
  });

  it("puts the search form, then the escaped title in the h1, inside the header", () => {
    const html = pageShell("A & B", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(
      /<header><form class="search" role="search"[^>]*>[\s\S]*<\/form><h1>A &amp; B<\/h1><\/header>/,
    );
  });

  it("sends the search form as a GET to /search with the text in q", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<form class="search" role="search" method="get" action="\/search">/);
    expect(html).toMatch(/<input id="search-box" type="search" name="q" /);
  });

  it("labels the search box for screen readers", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<label class="visually-hidden" for="search-box">Search notes<\/label>/);
  });

  it("puts the escaped query in the search box, and nothing when there is none", () => {
    const typed = pageShell("Notes", { body: "", sidebar: "", reload: false, query: 'a "b" <c>' });
    const none = pageShell("Notes", { body: "", sidebar: "", reload: false });
    expect(typed).toMatch(/name="q" value="a &quot;b&quot; &lt;c&gt;"/);
    expect(none).toMatch(/name="q" value=""/);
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
    const scriptText = reloadScriptOf(html);
    expect(html).toMatch(/<script[^>]*>[\s\S]*\/events[\s\S]*<\/script>/);
    expect(reloadPolicy()).toMatch(new RegExp(sha256Source(scriptText).replace(/[+/=]/g, "\\$&")));
  });

  it("includes no reload script when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", sidebar: "", reload: false });
    expect(html).not.toMatch(/EventSource/);
  });

  it("includes the search key script whose sha256 the policy allows, with or without reload", () => {
    for (const reload of [true, false]) {
      const html = pageShell("Notes", { body: "", sidebar: "", reload });
      const scriptText = keyScriptOf(html);
      expect(scriptText).toMatch(/search-box/);
      expect(reloadPolicy()).toMatch(
        new RegExp(sha256Source(scriptText).replace(/[+/=]/g, "\\$&")),
      );
    }
  });
});

const searchKeyScriptText =
  '{ const box = document.getElementById("search-box"); const hint = document.querySelector(".search-key"); if (box instanceof HTMLInputElement) { box.setAttribute("aria-keyshortcuts", "/"); hint?.removeAttribute("hidden"); document.addEventListener("keydown", (event) => { const target = event.target; const isTyping = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)); if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || isTyping) return; event.preventDefault(); box.focus(); box.select(); }); box.addEventListener("keydown", (event) => { if (event.key === "Escape") box.blur(); }); } }';

const searchFormHtml =
  '<form class="search" role="search" method="get" action="/search"><label class="visually-hidden" for="search-box">Search notes</label><span class="search-field"><input id="search-box" type="search" name="q" value="" placeholder="Search notes" autocomplete="off" spellcheck="false" enterkeyhint="search"><kbd class="search-key" hidden>/</kbd></span><button type="submit">Search</button></form>';

const eventsScriptText =
  'let usedToastTimer; let source; let releaseLock; let pendingUrl; let closed = false; function reloadUrl() { const url = new URL(location.href); if (url.searchParams.get("saved") === "1" && performance.now() < 5000) url.searchParams.set("saved", "2"); else url.searchParams.delete("saved"); return url; } function reloadWhenVisible() { if (document.visibilityState === "hidden") return; document.removeEventListener("visibilitychange", reloadWhenVisible); location.replace(pendingUrl); } function onChange() { const url = reloadUrl(); if (document.visibilityState !== "hidden") { location.replace(url); return; } pendingUrl = url; document.addEventListener("visibilitychange", reloadWhenVisible); } function onUsed(data) { let used; try { used = JSON.parse(data); } catch { return; } if (typeof used?.name !== "string" || typeof used.href !== "string") return; for (const link of document.querySelectorAll("a[href]")) { if (link.getAttribute("href") !== used.href) continue; link.classList.remove("used-flash"); void link.offsetWidth; link.classList.add("used-flash"); setTimeout(() => { link.classList.remove("used-flash"); }, 2500); } let toast = document.getElementById("used-toast"); if (toast === null) { toast = document.createElement("div"); toast.id = "used-toast"; toast.className = "used-toast"; toast.setAttribute("role", "status"); document.body.append(toast); } toast.textContent = `${used.name} reached the agent: ${used.reason}`; toast.classList.add("shown"); clearTimeout(usedToastTimer); usedToastTimer = setTimeout(() => { toast.classList.remove("shown"); }, 4000); } function listen(relay) { source = new EventSource("/events"); source.onmessage = () => { relay({ type: "change" }); onChange(); }; source.addEventListener("used", (event) => { relay({ type: "used", data: event.data }); onUsed(event.data); }); } addEventListener("pagehide", () => { closed = true; source?.close(); releaseLock?.(); }); addEventListener("pageshow", (event) => { if (event.persisted) location.replace(reloadUrl()); }); if (navigator.locks && typeof BroadcastChannel === "function") { const channel = new BroadcastChannel("zambil-events"); channel.onmessage = (message) => { const data = message.data; if (data?.type === "change") onChange(); else if (data?.type === "used") onUsed(data.data); }; navigator.locks.request("zambil-events", () => { if (closed) return; listen((data) => { channel.postMessage(data); }); return new Promise((resolve) => { releaseLock = resolve; }); }); } else { listen(() => {}); }';

describe("pageShell whole result", () => {
  it("joins the head, layout and events script lines when reload is true", () => {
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
        `<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a><a class="playground-link" href="/playground">Playground</a><a class="stats-link" href="/stats">Stats</a><nav>T & U</nav></aside><div class="content"><header>${searchFormHtml}<h1>Notes</h1></header><main><p>a & <i>b</i></p></main></div></div>`,
        `<script>${searchKeyScriptText}</script>`,
        `<script>${eventsScriptText}</script>`,
        "</body>",
        "</html>",
      ].join("\n"),
    );
  });

  it("has only the search key script and empty main and sidebar when reload is false and the inputs are empty", () => {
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
        `<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a><a class="playground-link" href="/playground">Playground</a><a class="stats-link" href="/stats">Stats</a></aside><div class="content"><header>${searchFormHtml}<h1>Notes</h1></header><main></main></div></div>`,
        `<script>${searchKeyScriptText}</script>`,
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

  it("allows scripts from this host and by two sha256 sources in script-src", () => {
    const tokens = directiveTokens(reloadPolicy(), { directiveName: "script-src" });
    expect(tokens).toHaveLength(3);
    expect(tokens?.[0]).toBe("'self'");
    for (const token of tokens?.slice(1) ?? []) {
      expect(token).toMatch(reloadScriptHashPattern);
    }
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

  it("is exactly the eight directives the contract names, with self and both scripts' sha256", () => {
    const keyHash = createHash("sha256").update(searchKeyScriptText).digest("base64");
    const hash = createHash("sha256").update(eventsScriptText).digest("base64");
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
        `script-src 'self' 'sha256-${keyHash}' 'sha256-${hash}'`,
        "style-src 'unsafe-inline'",
      ].sort(),
    );
  });
});
