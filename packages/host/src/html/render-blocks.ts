import type { Block, LinkResolver } from "../blocks/block.ts";
import { escapeHtml } from "../inline/escape-html.ts";
import { headingSlug } from "../inline/heading-slug.ts";
import { isNever } from "@zambil/core/is-never";
import { renderInline } from "../inline/render-inline.ts";
import { renderList } from "./render-list.ts";
import { renderTable } from "./render-table.ts";
import { scanVisibleLines } from "@zambil/core/scan-visible-lines";
import { splitBlocks } from "../blocks/split-blocks.ts";
import { splitFrontmatter } from "@zambil/core/split-frontmatter";

/** How note names become addresses, and whether the blocks sit in a quote or callout. */
interface RenderBlocksOptions {
  links: LinkResolver;
  nested?: boolean;
  /** How many quotes and callouts enclose these blocks. */
  depth?: number;
}

interface RenderHeadingOptions {
  level: number;
  text: string;
  options: RenderBlocksOptions;
}

type CodeBlock = Extract<Block, { kind: "code" }>;
type CalloutBlock = Extract<Block, { kind: "callout" }>;

const widgetPrefix = "zambil-";

/** How many quotes and callouts may nest; a body inside that many is kept as one escaped paragraph. */
const maxNestingDepth = 100;

/**
 * HTML for blocks, joined with `\n`. Every text field is escaped or rendered inline, so no note content
 * runs. A `zambil-` fence becomes a widget `<pre>` only outside a quote or callout (`nested`).
 */
export function renderBlocks(blocks: readonly Block[], options: RenderBlocksOptions): string {
  const rendered = blocks.map((block) => renderBlock(block, options));
  return rendered.join("\n");
}

/** HTML for a whole note file, without its frontmatter. Comments are removed and nothing in the note is run. */
export function renderMarkdown(content: string, options: RenderBlocksOptions): string {
  const { content: body } = splitFrontmatter(content);
  return renderBlocks(splitBlocks(scanVisibleLines(body)), options);
}

function renderBlock(block: Block, options: RenderBlocksOptions): string {
  switch (block.kind) {
    case "heading":
      return renderHeading({ level: block.level, text: block.text, options });
    case "paragraph":
      return `<p>${renderInline(block.text, options)}</p>`;
    case "rule":
      return "<hr>";
    case "list":
      return renderList(block.items, {
        ordered: block.ordered,
        start: block.start,
        links: options.links,
      });
    case "table":
      return renderTable(block, { links: options.links });
    case "math":
      return `<div class="math">${escapeHtml(block.tex)}</div>`;
    case "code":
      return renderCode(block, { nested: options.nested === true });
    case "quote":
      return `<blockquote>${renderBody(block.body, options)}</blockquote>`;
    case "callout":
      return renderCallout(block, options);
    default:
      return isNever(block);
  }
}

function renderHeading(options: RenderHeadingOptions): string {
  const content = renderInline(options.text, options.options);
  return `<h${options.level} id="${headingSlug(options.text)}">${content}</h${options.level}>`;
}

interface RenderCodeOptions {
  nested: boolean;
}

function renderCode(block: CodeBlock, options: RenderCodeOptions): string {
  const code = escapeHtml(block.code);
  if (block.language === "mermaid") {
    return `<pre class="mermaid">${code}</pre>`;
  }
  if (!options.nested && isWidget(block.language)) {
    const widget = escapeHtml(block.language);
    return `<pre class="zambil-widget" data-widget="${widget}"><code>${code}</code></pre>`;
  }
  if (block.language === "") {
    return `<pre><code>${code}</code></pre>`;
  }
  return `<pre><code class="language-${escapeHtml(block.language)}">${code}</code></pre>`;
}

function isWidget(language: string): boolean {
  return language.startsWith(widgetPrefix) && language.length > widgetPrefix.length;
}

function renderCallout(block: CalloutBlock, options: RenderBlocksOptions): string {
  const title = renderInline(block.title, options);
  const content = `<div class="callout-content">${renderBody(block.body, options)}</div>`;
  const shell = `<div class="callout" data-callout="${escapeHtml(block.type)}">`;
  if (block.fold === "none") {
    return `${shell}<div class="callout-title">${title}</div>${content}</div>`;
  }
  const openAttribute = block.fold === "open" ? " open" : "";
  return `${shell}<details${openAttribute}><summary class="callout-title">${title}</summary>${content}</details></div>`;
}

function renderBody(body: string, options: RenderBlocksOptions): string {
  const depth = options.depth ?? 0;
  const lines = scanVisibleLines(body);
  if (depth >= maxNestingDepth) {
    const texts = lines.map((line) => line.text);
    const text = texts.join("\n");
    return `<p>${escapeHtml(text)}</p>`;
  }
  return renderBlocks(splitBlocks(lines), { links: options.links, nested: true, depth: depth + 1 });
}
