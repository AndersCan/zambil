import type { Align, Block, LinkResolver } from "../blocks/block.ts";
import { renderInline } from "../inline/render-inline.ts";

/** How note names become addresses. */
export interface RenderTableOptions {
  links: LinkResolver;
}

/** A table block. */
export type TableBlock = Extract<Block, { kind: "table" }>;

/**
 * HTML for a table, with no whitespace between tags. Cells are rendered inline and columns with an
 * alignment carry a `text-align` style on every cell in them. A column past the end of `align` is
 * unaligned, and a table with no rows keeps an empty `<tbody>`.
 */
export function renderTable(table: TableBlock, options: RenderTableOptions): string {
  const headerRow = renderRow(table.header, {
    tag: "th",
    align: table.align,
    links: options.links,
  });
  let bodyRows = "";
  for (const row of table.rows) {
    bodyRows += renderRow(row, { tag: "td", align: table.align, links: options.links });
  }
  return `<table><thead>${headerRow}</thead><tbody>${bodyRows}</tbody></table>`;
}

interface RenderRowOptions {
  tag: "th" | "td";
  align: readonly Align[];
  links: LinkResolver;
}

const alignAttributes: Readonly<Record<Align, string>> = {
  left: ' style="text-align:left"',
  center: ' style="text-align:center"',
  right: ' style="text-align:right"',
  none: "",
};

function renderRow(cells: readonly string[], options: RenderRowOptions): string {
  const { tag, align, links } = options;
  let html = "";
  for (const [column, text] of cells.entries()) {
    html += `<${tag}${alignAttribute(align[column])}>${renderInline(text, { links })}</${tag}>`;
  }
  return `<tr>${html}</tr>`;
}

function alignAttribute(align: Align | undefined): string {
  return align === undefined ? "" : alignAttributes[align];
}
