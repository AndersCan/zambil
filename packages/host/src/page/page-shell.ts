import { createHash } from "node:crypto";
import { escapeHtml } from "../inline/escape-html.ts";
import { pageStyle } from "./page-style.ts";

/** The page's main content and the sidebar's tree, as HTML, and whether the page reloads itself when a note changes. */
export interface PageShellOptions {
  body: string;
  sidebar: string;
  reload: boolean;
}

/** Reloads on a note change. A `saved=1` within 5 s of load (the save's own change) becomes `saved=2`; any other change drops `saved`. */
const reloadScript =
  'new EventSource("/events").onmessage = () => { const url = new URL(location.href); if (url.searchParams.get("saved") === "1" && performance.now() < 5000) url.searchParams.set("saved", "2"); else url.searchParams.delete("saved"); location.replace(url); };';

/** A complete HTML page with the escaped title, the stylesheet, the sidebar and body inserted as given, and the reload script when `reload` is true. The reload drops a `saved` query. */
export function pageShell(title: string, options: PageShellOptions): string {
  const escapedTitle = escapeHtml(title);
  const layout = `<div class="layout"><aside class="sidebar"><a class="brand" href="/">zambil</a>${options.sidebar}</aside><div class="content"><header><h1>${escapedTitle}</h1></header><main>${options.body}</main></div></div>`;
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
  ];
  if (options.reload) {
    lines.push(`<script>${reloadScript}</script>`);
  }
  lines.push("</body>", "</html>");
  return lines.join("\n");
}

/**
 * The content security policy: `default-src 'none'`, the reload script only by its sha256, inline
 * styles, images from this host, `https:` and `data:`, `connect-src 'self'`, and `base-uri`,
 * `frame-ancestors` set to `'none'`, and `form-action 'self'`, so the filter form can submit.
 */
export function reloadPolicy(): string {
  const reloadScriptHash = createHash("sha256").update(reloadScript).digest("base64");
  return [
    "default-src 'none'",
    `script-src 'sha256-${reloadScriptHash}'`,
    "style-src 'unsafe-inline'",
    "img-src 'self' https: data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
