import type { LinkResolver, ListItem } from "../blocks/block.ts";
import { renderInline } from "../inline/render-inline.ts";

/** Whether the list is numbered, its first number, and how note names become addresses. */
export interface RenderListOptions {
  ordered: boolean;
  start: number;
  links: LinkResolver;
}

interface OpenListOptions {
  tag: "ol" | "ul";
  start: number | undefined;
}

interface CloseLevelsOptions {
  tag: "ol" | "ul";
  from: number;
  to: number;
}

/**
 * HTML for a list's items, nested by `depth`. Items must come as `readList` gives them: the first at
 * depth 0, each at most one deeper than the one before. An empty list gives `""`.
 */
export function renderList(items: readonly ListItem[], options: RenderListOptions): string {
  const tag = options.ordered ? "ol" : "ul";
  const firstStart = options.ordered && options.start !== 1 ? options.start : undefined;
  const [first, ...rest] = items;
  if (first === undefined) return "";
  let html = openList({ tag, start: firstStart }) + openItem(first, options);
  let previousDepth = first.depth;
  for (const listItem of rest) {
    if (listItem.depth > previousDepth) {
      html += openList({ tag, start: undefined });
    } else {
      html += "</li>" + closeLevels({ tag, from: previousDepth, to: listItem.depth });
    }
    html += openItem(listItem, options);
    previousDepth = listItem.depth;
  }
  html += "</li>" + closeLevels({ tag, from: previousDepth, to: 0 });
  return html + `</${tag}>`;
}

function openList(list: OpenListOptions): string {
  return list.start === undefined ? `<${list.tag}>` : `<${list.tag} start="${list.start}">`;
}

function openItem(item: ListItem, options: RenderListOptions): string {
  const text = renderInline(item.text, { links: options.links });
  if (item.task === "open") {
    return `<li class="task" data-task="open"><input type="checkbox" disabled> ${text}`;
  }
  if (item.task === "done") {
    return `<li class="task" data-task="done"><input type="checkbox" disabled checked> ${text}`;
  }
  return `<li>${text}`;
}

/** Closes each list deeper than `to` and the item that holds it, from depth `from` upward. */
function closeLevels(levels: CloseLevelsOptions): string {
  let html = "";
  for (let depth = levels.from; depth > levels.to; depth--) {
    html += `</${levels.tag}></li>`;
  }
  return html;
}
