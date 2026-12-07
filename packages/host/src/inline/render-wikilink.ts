import { escapeHtml } from "./escape-html.ts";
import { headingSlug } from "./heading-slug.ts";
import type { LinkResolver } from "../blocks/block.ts";
import { parseLinkTarget } from "@zambil/core/parse-link-target";

/** Whether the link was an embed (`![[…]]`), and how note names become addresses. */
export interface RenderWikilinkOptions {
  embed: boolean;
  links: LinkResolver;
}

/**
 * HTML for a wikilink, given what is between `[[` and `]]`. The shown text is the part after the first
 * `|` (or the trimmed target); a target with no note name links to the heading on the current page.
 * Unresolved notes get `is-unresolved` and no href.
 */
export function renderWikilink(inner: string, options: RenderWikilinkOptions): string {
  const [target = "", ...afterPipe] = inner.split("|");
  const pipeText = afterPipe.join("|").trim();
  const shown = escapeHtml(pipeText || target.trim());

  const hash = target.indexOf("#");
  const heading = hash < 0 ? "" : target.slice(hash + 1).trim();
  const anchor = heading ? `#${headingSlug(heading)}` : "";

  const name = parseLinkTarget(`[[${target}]]`);
  const embedClass = options.embed ? " internal-embed" : "";
  const classes = `internal-link${embedClass}`;

  if (name === "") {
    const selfHref = anchor || "#";
    return `<a class="${classes}" href="${selfHref}">${shown}</a>`;
  }

  const address = options.links(name);
  if (address === undefined) {
    return `<a class="${classes} is-unresolved">${shown}</a>`;
  }
  return `<a class="${classes}" href="${escapeHtml(address + anchor)}">${shown}</a>`;
}
