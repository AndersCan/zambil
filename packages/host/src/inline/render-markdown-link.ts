import { escapeHtml } from "./escape-html.ts";
import type { LinkResolver } from "../blocks/block.ts";
import { parseLinkTarget } from "@zambil/core/parse-link-target";

/** The link's url, whether it is an image, and how note names become addresses. */
export interface RenderMarkdownLinkOptions {
  url: string;
  image: boolean;
  links: LinkResolver;
}

interface NoteLinkOptions {
  name: string;
  links: LinkResolver;
}

const ALLOWED_SCHEME = /^(?:https?:\/\/|mailto:)/i;
const SCHEME_BEFORE_PATH = /^[^/?#]*:/;
const MARKDOWN_SUFFIX = /\.md$/i;
const HTML_TAG = /<[^>]*>/g;

/**
 * HTML for `[label](url)`, or for `![label](url)` when `image`; `label` is HTML already. A url with a
 * scheme other than http, https or mailto gives `label` alone. A relative `.md` url links to a note
 * through `links`, so a caller must pass a resolver that can answer for any note name.
 */
export function renderMarkdownLink(label: string, options: RenderMarkdownLinkOptions): string {
  const url = options.url.trim();
  if (!isAllowedUrl(url)) {
    return label;
  }
  if (isNoteUrl(url)) {
    return renderNoteLink(label, { name: parseLinkTarget(url), links: options.links });
  }
  if (options.image) {
    const alt = label.replace(HTML_TAG, "");
    return `<img src="${escapeHtml(url)}" alt="${alt}">`;
  }
  return `<a href="${escapeHtml(url)}">${label}</a>`;
}

function isAllowedUrl(url: string): boolean {
  return ALLOWED_SCHEME.test(url) || !SCHEME_BEFORE_PATH.test(url);
}

function isNoteUrl(url: string): boolean {
  return !SCHEME_BEFORE_PATH.test(url) && MARKDOWN_SUFFIX.test(url);
}

function renderNoteLink(label: string, options: NoteLinkOptions): string {
  const address = options.links(options.name);
  if (address === undefined) {
    return `<a class="internal-link is-unresolved">${label}</a>`;
  }
  return `<a class="internal-link" href="${escapeHtml(address)}">${label}</a>`;
}
