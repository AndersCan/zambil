import { createHash } from "node:crypto";
import { escapeHtml } from "../inline/escape-html.ts";
import { pageStyle } from "./page-style.ts";

/** The page's main content, as HTML, and whether the page reloads itself when a note changes. */
export interface PageShellOptions {
  body: string;
  reload: boolean;
}

const reloadScript = 'new EventSource("/events").onmessage = () => location.reload();';

/**
 * A whole HTML page: `title` escaped in `<title>` and an `<h1>` linking to `/`, `body` in `<main>`,
 * `pageStyle`, and when `reload` a script that reloads on each `/events` message. Its content
 * security policy is `reloadPolicy`, so no other script runs.
 */
export function pageShell(title: string, options: PageShellOptions): string {
  const escapedTitle = escapeHtml(title);
  const reloadTags = options.reload ? [`<script>${reloadScript}</script>`] : [];
  return [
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
    `<header><h1><a href="/">${escapedTitle}</a></h1></header>`,
    `<main>${options.body}</main>`,
    ...reloadTags,
    "</body>",
    "</html>",
  ].join("\n");
}

/**
 * The content security policy: `default-src 'none'`, the reload script only by its sha256, inline
 * styles, images from this host, `https:` and `data:`, `connect-src 'self'`, and `base-uri`,
 * `form-action` and `frame-ancestors` set to `'none'`.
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
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}
