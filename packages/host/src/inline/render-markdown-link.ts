import { escapeHtml } from "./escape-html.ts";
import { headingSlug } from "./heading-slug.ts";
import type { LinkResolver } from "../blocks/block.ts";
import { parseLinkTarget } from "@zambil/core/parse-link-target";

/** The link's url, whether it is an image, and how note names become addresses. */
interface RenderMarkdownLinkOptions {
  url: string;
  image: boolean;
  links: LinkResolver;
}

interface NoteLinkOptions {
  path: string;
  heading: string;
  links: LinkResolver;
}

const ALLOWED_SCHEME = /^(?:https?:\/\/|mailto:)/i;
const SCHEME_BEFORE_PATH = /^[^/?#]*:/;
const PROTOCOL_RELATIVE = /^[/\\]{2}/;
const ASCII_TAB_OR_NEWLINE = /[\t\n\r]/g;
const MARKDOWN_SUFFIX = /\.md$/i;
const HTML_TAG = /<[^>]*>/g;

/**
 * HTML for `[label](url)`, or `![label](url)` when `image`; `label` is HTML already. A scheme other
 * than http, https or mailto, or a start of two slashes or backslashes, gives `label` alone. A
 * relative `.md` path links to its note through `links`: percent-decoded when it decodes, with a
 * `#heading` suffix added to the address as `#` plus its `headingSlug`.
 */
export function renderMarkdownLink(label: string, options: RenderMarkdownLinkOptions): string {
  const url = options.url.trim();
  if (!isAllowedUrl(url)) {
    return label;
  }
  const hash = url.indexOf("#");
  const path = hash === -1 ? url : url.slice(0, hash);
  if (isNoteUrl(path)) {
    const heading = hash === -1 ? "" : url.slice(hash + 1);
    return renderNoteLink(label, { path, heading, links: options.links });
  }
  if (options.image) {
    const alt = label.replace(HTML_TAG, "");
    return `<img src="${escapeHtml(url)}" alt="${alt}">`;
  }
  return `<a href="${escapeHtml(url)}">${label}</a>`;
}

function isAllowedUrl(url: string): boolean {
  const browserRead = withoutLeadingControls(url).replace(ASCII_TAB_OR_NEWLINE, "");
  return (
    !PROTOCOL_RELATIVE.test(browserRead) &&
    (ALLOWED_SCHEME.test(url) || !SCHEME_BEFORE_PATH.test(url))
  );
}

/** A browser skips every leading character up to and including the space (code 32). */
function withoutLeadingControls(url: string): string {
  let start = 0;
  while (start < url.length && url.charCodeAt(start) <= 0x20) {
    start++;
  }
  return url.slice(start);
}

function isNoteUrl(path: string): boolean {
  return !SCHEME_BEFORE_PATH.test(path) && MARKDOWN_SUFFIX.test(path);
}

function renderNoteLink(label: string, options: NoteLinkOptions): string {
  const address = options.links(parseLinkTarget(decodePath(options.path)));
  if (address === undefined) {
    return `<a class="internal-link is-unresolved">${label}</a>`;
  }
  const slug = headingSlug(decodePath(options.heading));
  const href = slug === "" ? address : `${address}#${slug}`;
  return `<a class="internal-link" href="${escapeHtml(href)}">${label}</a>`;
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
