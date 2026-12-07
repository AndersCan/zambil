import type { BlockRead, ListItem, Task } from "./block.ts";
import { type ListMarker, listMarkerOf } from "./list-marker.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

/** Where to start reading: the index of the first line. */
interface ReadListOptions {
  start: number;
}

const leadingWhitespace = /^[ \t]*/;
const taskPrefix = /^\[(.)\](?: |$)/u;

/**
 * Reads the list whose first item is at `lines[options.start]`, or returns `undefined` when that line is not a
 * text line with a list marker. The list ends at the first blank, code or other line, or at a marker of the
 * other kind at indent 0. An item is one deeper than the nearest earlier open item indented at least 2
 * less (0 with none), so tabs and spaces nest alike and depth grows at most one per item.
 */
export function readList(
  lines: readonly VisibleLine[],
  options: ReadListOptions,
): BlockRead | undefined {
  const firstLine = lines[options.start];
  if (firstLine?.kind !== "text") return undefined;
  const first = listMarkerOf(firstLine.text);
  if (first === undefined) return undefined;
  const head = itemOf(first, { depth: 0 });
  const listItems: ListItem[] = [head];
  // The indents of the items that are open at the current item, outermost first.
  const openIndents: number[] = [first.indent];
  let last: ListItem = head;
  let next = options.start + 1;
  for (const line of lines.slice(next)) {
    if (line.kind !== "text") break;
    const marker = listMarkerOf(line.text);
    if (marker === undefined) {
      if (!continuesItem(line.text)) break;
      const continuation = line.text.trim();
      last.text += `\n${continuation}`;
    } else {
      const endsList = marker.indent === 0 && marker.ordered !== first.ordered;
      if (endsList) break;
      while ((openIndents.at(-1) ?? -Infinity) + 2 > marker.indent) {
        openIndents.pop();
      }
      last = itemOf(marker, { depth: openIndents.length });
      openIndents.push(marker.indent);
      listItems.push(last);
    }
    next += 1;
  }
  return {
    block: {
      kind: "list",
      ordered: first.ordered,
      start: first.ordered ? first.number : 1,
      items: listItems,
    },
    next,
  };
}

interface ItemOfOptions {
  depth: number;
}

function itemOf(marker: ListMarker, options: ItemOfOptions): ListItem {
  const { task, text } = taskOf(marker.rest);
  return { text, depth: options.depth, ordered: marker.ordered, task };
}

function taskOf(rest: string): { task: Task; text: string } {
  const match = taskPrefix.exec(rest);
  if (match === null) return { task: "none", text: rest.trim() };
  const mark = match[1];
  return {
    task: mark === " " ? "open" : "done",
    text: rest.slice(match[0].length).trim(),
  };
}

function continuesItem(text: string): boolean {
  return indentOf(text) >= 2 && text.trim() !== "";
}

function indentOf(text: string): number {
  let width = 0;
  for (const char of leadingWhitespace.exec(text)?.[0] ?? "") {
    width += char === "\t" ? 4 : 1;
  }
  return width;
}
