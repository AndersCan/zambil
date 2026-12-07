import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver, ListItem } from "../blocks/block.ts";
import { renderList } from "./render-list.ts";

interface ItemOptions {
  depth?: number;
  ordered?: boolean;
  task?: ListItem["task"];
}

const noLinks: LinkResolver = () => undefined;

function makeListItem(text: string, options: ItemOptions = {}): ListItem {
  return {
    text,
    depth: options.depth ?? 0,
    ordered: options.ordered ?? false,
    task: options.task ?? "none",
  };
}

function orderedAt(start: number) {
  return { ordered: true, start, links: noLinks };
}

const unordered = { ordered: false, start: 1, links: noLinks };

describe("renderList", () => {
  test("renders no items as an empty string", () => {
    expect(renderList([], unordered)).toEqual("");
  });

  test("renders a flat list as one list of items with no whitespace between tags", () => {
    expect(renderList([makeListItem("a"), makeListItem("b")], unordered)).toEqual(
      "<ul><li>a</li><li>b</li></ul>",
    );
  });

  test("uses an ol tag for an ordered list whose start is 1", () => {
    expect(renderList([makeListItem("a"), makeListItem("b")], orderedAt(1))).toEqual(
      "<ol><li>a</li><li>b</li></ol>",
    );
  });

  test("opens an ol with a start attribute when the start is above 1", () => {
    expect(renderList([makeListItem("a"), makeListItem("b")], orderedAt(3))).toEqual(
      '<ol start="3"><li>a</li><li>b</li></ol>',
    );
  });

  test("opens an ol with a start attribute when the start is 0", () => {
    expect(renderList([makeListItem("a")], orderedAt(0))).toEqual('<ol start="0"><li>a</li></ol>');
  });

  test("opens an ol with a start attribute when the start is negative", () => {
    expect(renderList([makeListItem("a")], orderedAt(-2))).toEqual(
      '<ol start="-2"><li>a</li></ol>',
    );
  });

  test("uses a ul tag for an unordered list and never writes its start", () => {
    expect(renderList([makeListItem("a")], { ordered: false, start: 5, links: noLinks })).toEqual(
      "<ul><li>a</li></ul>",
    );
  });

  test("opens a nested ol by its first item's ordered, without a start attribute, whatever the start", () => {
    expect(
      renderList([makeListItem("a"), makeListItem("b", { depth: 1, ordered: true })], orderedAt(3)),
    ).toEqual('<ol start="3"><li>a<ol><li>b</li></ol></li></ol>');
  });

  test("opens a deeper item's list inside the open li before it", () => {
    expect(renderList([makeListItem("a"), makeListItem("b", { depth: 1 })], unordered)).toEqual(
      "<ul><li>a<ul><li>b</li></ul></li></ul>",
    );
  });

  test("closes back to the depth of a shallower item, as in the contract example", () => {
    expect(
      renderList(
        [makeListItem("a"), makeListItem("b", { depth: 1 }), makeListItem("c")],
        unordered,
      ),
    ).toEqual("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
  });

  test("closes lists and items across two levels when an item is back at depth 0", () => {
    expect(
      renderList(
        [
          makeListItem("a"),
          makeListItem("b", { depth: 1 }),
          makeListItem("c", { depth: 2 }),
          makeListItem("d"),
        ],
        unordered,
      ),
    ).toEqual("<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>");
  });

  test("closes back to an intermediate depth and keeps that depth's list open", () => {
    expect(
      renderList(
        [
          makeListItem("a"),
          makeListItem("b", { depth: 1 }),
          makeListItem("c", { depth: 2 }),
          makeListItem("d", { depth: 1 }),
        ],
        unordered,
      ),
    ).toEqual("<ul><li>a<ul><li>b<ul><li>c</li></ul></li><li>d</li></ul></li></ul>");
  });

  test("renders an open task with a disabled unchecked checkbox and a space before its text", () => {
    expect(renderList([makeListItem("a", { task: "open" })], unordered)).toEqual(
      '<ul><li class="task" data-task="open"><input type="checkbox" disabled> a</li></ul>',
    );
  });

  test("renders a done task with a disabled checked checkbox and a space before its text", () => {
    expect(renderList([makeListItem("a", { task: "done" })], unordered)).toEqual(
      '<ul><li class="task" data-task="done"><input type="checkbox" disabled checked> a</li></ul>',
    );
  });

  test("renders an item with no task as a plain li, with no checkbox", () => {
    expect(renderList([makeListItem("a", { task: "none" })], unordered)).toEqual(
      "<ul><li>a</li></ul>",
    );
  });
});
