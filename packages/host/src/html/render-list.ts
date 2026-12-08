import type { LinkResolver, ListItem } from "../blocks/block.ts";
import { renderInline } from "../inline/render-inline.ts";

/** Whether the list is numbered, its first number, and how note names become addresses. */
interface RenderListOptions {
  ordered: boolean;
  start: number;
  links: LinkResolver;
}

type ListTag = "ol" | "ul";

interface OpenListOptions {
  tag: ListTag;
  start: number | undefined;
}

interface CloseLevelsOptions {
  open: ListTag[];
  from: number;
  to: number;
}

/**
 * HTML for a list's items, nested by `depth`. Items must come as `readList` gives them: the first at
 * depth 0, each at most one deeper than the one before. The outer list is `<ol>` when
 * `options.ordered`; each nested list is `<ol>` or `<ul>` by its first item's `ordered`. A nested item
 * of the other kind closes that list and opens a new one of its own kind beside it. The outer list
 * keeps its tag. An empty list gives `""`.
 */
export function renderList(items: readonly ListItem[], options: RenderListOptions): string {
  const outer: ListTag = options.ordered ? "ol" : "ul";
  const firstStart = options.ordered && options.start !== 1 ? options.start : undefined;
  const [first, ...rest] = items;
  if (first === undefined) return "";
  // open[depth] is the tag of the list open at that depth; a nested item of the other kind replaces it.
  const open: ListTag[] = [outer];
  let html = openList({ tag: outer, start: firstStart }) + openItem(first, options);
  let previousDepth = first.depth;
  for (const listItem of rest) {
    const tag: ListTag = listItem.ordered ? "ol" : "ul";
    if (listItem.depth > previousDepth) {
      open.push(tag);
      html += openList({ tag, start: undefined });
    } else {
      html += "</li>" + closeLevels({ open, from: previousDepth, to: listItem.depth });
      if (listItem.depth > 0 && open[listItem.depth] !== tag) {
        // A nested item of the other kind starts a new list beside the one it closes.
        html += `</${open[listItem.depth]}>`;
        open[listItem.depth] = tag;
        html += openList({ tag, start: undefined });
      }
    }
    html += openItem(listItem, options);
    previousDepth = listItem.depth;
  }
  html += "</li>" + closeLevels({ open, from: previousDepth, to: 0 });
  return html + `</${outer}>`;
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

/** Closes each list deeper than `to` with its own tag, and the item that holds it, from depth `from` upward. */
function closeLevels(levels: CloseLevelsOptions): string {
  let html = "";
  for (let depth = levels.from; depth > levels.to; depth--) {
    const tag = levels.open[depth] ?? levels.open[0];
    html += `</${tag}></li>`;
    levels.open.pop();
  }
  return html;
}
