import { createHash } from "node:crypto";
import { escapeHtml } from "../inline/escape-html.ts";
import { pageStyle } from "./page-style.ts";

/**
 * The page's main content and the sidebar's tree, as HTML, whether the page reloads itself when a note
 * changes, and the text to show in the search box (none is empty).
 */
export interface PageShellOptions {
  body: string;
  sidebar: string;
  reload: boolean;
  query?: string;
}

/**
 * Handles `/events` in one inline script.
 * - One EventSource per origin: the lock winner relays to the channel; without locks, one per tab.
 * - `pagehide` closes it and frees the lock; a page back from the back/forward cache reloads.
 * - A change reloads (`saved=1` within 5 s becomes `saved=2`); a hidden tab waits until visible.
 * - A `used` event flashes links and shows a text toast.
 */
export const eventsScript =
  'let usedToastTimer; let source; let releaseLock; let pendingUrl; let closed = false; function reloadUrl() { const url = new URL(location.href); if (url.searchParams.get("saved") === "1" && performance.now() < 5000) url.searchParams.set("saved", "2"); else url.searchParams.delete("saved"); return url; } function reloadWhenVisible() { if (document.visibilityState === "hidden") return; document.removeEventListener("visibilitychange", reloadWhenVisible); location.replace(pendingUrl); } function onChange() { const url = reloadUrl(); if (document.visibilityState !== "hidden") { location.replace(url); return; } pendingUrl = url; document.addEventListener("visibilitychange", reloadWhenVisible); } function onUsed(data) { let used; try { used = JSON.parse(data); } catch { return; } if (typeof used?.name !== "string" || typeof used.href !== "string") return; for (const link of document.querySelectorAll("a[href]")) { if (link.getAttribute("href") !== used.href) continue; link.classList.remove("used-flash"); void link.offsetWidth; link.classList.add("used-flash"); setTimeout(() => { link.classList.remove("used-flash"); }, 2500); } let toast = document.getElementById("used-toast"); if (toast === null) { toast = document.createElement("div"); toast.id = "used-toast"; toast.className = "used-toast"; toast.setAttribute("role", "status"); document.body.append(toast); } toast.textContent = `${used.name} reached the agent: ${used.reason}`; toast.classList.add("shown"); clearTimeout(usedToastTimer); usedToastTimer = setTimeout(() => { toast.classList.remove("shown"); }, 4000); } function listen(relay) { source = new EventSource("/events"); source.onmessage = () => { relay({ type: "change" }); onChange(); }; source.addEventListener("used", (event) => { relay({ type: "used", data: event.data }); onUsed(event.data); }); } addEventListener("pagehide", () => { closed = true; source?.close(); releaseLock?.(); }); addEventListener("pageshow", (event) => { if (event.persisted) location.replace(reloadUrl()); }); if (navigator.locks && typeof BroadcastChannel === "function") { const channel = new BroadcastChannel("zambil-events"); channel.onmessage = (message) => { const data = message.data; if (data?.type === "change") onChange(); else if (data?.type === "used") onUsed(data.data); }; navigator.locks.request("zambil-events", () => { if (closed) return; listen((data) => { channel.postMessage(data); }); return new Promise((resolve) => { releaseLock = resolve; }); }); } else { listen(() => {}); }';

/** `/` outside a text field focuses the search box and selects its text; Escape leaves the box. It also shows the `/` hint. */
const searchKeyScript =
  '{ const box = document.getElementById("search-box"); const hint = document.querySelector(".search-key"); if (box instanceof HTMLInputElement) { box.setAttribute("aria-keyshortcuts", "/"); hint?.removeAttribute("hidden"); document.addEventListener("keydown", (event) => { const target = event.target; const isTyping = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)); if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || isTyping) return; event.preventDefault(); box.focus(); box.select(); }); box.addEventListener("keydown", (event) => { if (event.key === "Escape") box.blur(); }); } }';

/**
 * The search form at the top of every page: a GET to `/search` with the text in `q`, a label for
 * screen readers, and the `/` hint, hidden until the key script shows it.
 */
function searchForm(query: string): string {
  const escapedQuery = escapeHtml(query);
  return `<form class="search" role="search" method="get" action="/search"><label class="visually-hidden" for="search-box">Search notes</label><span class="search-field"><input id="search-box" type="search" name="q" value="${escapedQuery}" placeholder="Search notes" autocomplete="off" spellcheck="false" enterkeyhint="search"><kbd class="search-key" hidden>/</kbd></span><button type="submit">Search</button></form>`;
}

/**
 * A complete HTML page with the escaped title, the stylesheet, the sidebar and body inserted as given,
 * the search form with the escaped `query`, the search key script, and the events script when `reload`
 * is true.
 */
export function pageShell(title: string, options: PageShellOptions): string {
  const escapedTitle = escapeHtml(title);
  const search = searchForm(options.query ?? "");
  const layout = `<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a><a class="playground-link" href="/playground">Playground</a><a class="stats-link" href="/stats">Stats</a>${options.sidebar}</aside><div class="content"><header>${search}<h1>${escapedTitle}</h1></header><main>${options.body}</main></div></div>`;
  const lines = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${reloadPolicy()}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapedTitle}</title>`,
    `<style>${pageStyle}</style>`,
    "</head>",
    "<body>",
    layout,
    `<script>${searchKeyScript}</script>`,
  ];
  if (options.reload) {
    lines.push(`<script>${eventsScript}</script>`);
  }
  lines.push("</body>", "</html>");
  return lines.join("\n");
}

function scriptSource(script: string): string {
  const digest = createHash("sha256").update(script).digest("base64");
  return `'sha256-${digest}'`;
}

/**
 * The content security policy: `default-src 'none'`, scripts from this host (`'self'`, for the editor
 * script served at `/assets/editor.js`) or the search key and events scripts by their sha256, inline
 * styles, images from this host, `https:` and `data:`, `connect-src 'self'`, `base-uri` and
 * `frame-ancestors` set to `'none'`, and `form-action 'self'`, so the search form can submit.
 */
export function reloadPolicy(): string {
  const searchKeyHash = scriptSource(searchKeyScript);
  const eventsScriptHash = scriptSource(eventsScript);
  return [
    "default-src 'none'",
    `script-src 'self' ${searchKeyHash} ${eventsScriptHash}`,
    "style-src 'unsafe-inline'",
    "img-src 'self' https: data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
