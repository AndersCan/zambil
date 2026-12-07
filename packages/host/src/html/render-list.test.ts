import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver, ListItem } from "../blocks/block.ts";
import { renderList } from "./render-list.ts";

const noLinks: LinkResolver = () => undefined;
const unordered = { ordered: false, start: 1, links: noLinks };

interface ItemOptions {
  depth?: number;
  ordered?: boolean;
  task?: ListItem["task"];
}

function item(text: string, options: ItemOptions = {}): ListItem {
  return {
    text,
    depth: options.depth ?? 0,
    ordered: options.ordered ?? false,
    task: options.task ?? "none",
  };
}

describe("renderList happy path", () => {
  test("renders a single item as one ul with one li", () => {
    expect(renderList([item("a")], unordered)).toEqual("<ul><li>a</li></ul>");
  });

  test("renders an ordered list with start 1 as a bare ol", () => {
    expect(renderList([item("a"), item("b")], { ordered: true, start: 1, links: noLinks })).toEqual(
      "<ol><li>a</li><li>b</li></ol>",
    );
  });

  test("renders a sibling after a nested run back at depth 0 on the same list", () => {
    expect(
      renderList(
        [
          item("a", { depth: 0 }),
          item("b", { depth: 1 }),
          item("c", { depth: 0 }),
          item("d", { depth: 0 }),
        ],
        unordered,
      ),
    ).toEqual("<ul><li>a<ul><li>b</li></ul></li><li>c</li><li>d</li></ul>");
  });

  test("keeps the start attribute on the top list only when nested lists open inside it", () => {
    expect(
      renderList([item("a"), item("b", { depth: 1, ordered: true }), item("c")], {
        ordered: true,
        start: 7,
        links: noLinks,
      }),
    ).toEqual('<ol start="7"><li>a<ol><li>b</li></ol></li><li>c</li></ol>');
  });

  test("renders a task item with the checkbox before its text and no class on plain siblings", () => {
    expect(renderList([item("a", { depth: 0, task: "done" }), item("b")], unordered)).toEqual(
      '<ul><li class="task" data-task="done"><input type="checkbox" disabled checked> a</li><li>b</li></ul>',
    );
  });

  test("renders a nested task item inside its parent's open li", () => {
    expect(renderList([item("a"), item("b", { depth: 1, task: "open" })], unordered)).toEqual(
      '<ul><li>a<ul><li class="task" data-task="open"><input type="checkbox" disabled> b</li></ul></li></ul>',
    );
  });
});

describe("renderList edges", () => {
  test("gives an empty string for no items in an ordered list too", () => {
    expect(renderList([], { ordered: true, start: 4, links: noLinks })).toEqual("");
  });

  test("closes the same number of levels as it opened for a deep item at the end", () => {
    expect(
      renderList(
        [item("a"), item("b", { depth: 1 }), item("c", { depth: 2 }), item("d", { depth: 3 })],
        unordered,
      ),
    ).toEqual("<ul><li>a<ul><li>b<ul><li>c<ul><li>d</li></ul></li></ul></li></ul></li></ul>");
  });

  test("closes a deep run back to depth 0 and then a sibling at depth 0 opens no new list", () => {
    expect(
      renderList([item("a"), item("b", { depth: 1 }), item("c", { depth: 0 })], unordered),
    ).toEqual("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
  });

  test("passes the text through renderInline, so a link resolved by the resolver is rendered", () => {
    const links: LinkResolver = (name) => (name === "Acme Shop" ? "/notes/acme-shop" : undefined);
    expect(renderList([item("see [[Acme Shop]]")], { ordered: false, start: 1, links })).toEqual(
      '<ul><li>see <a class="internal-link" href="/notes/acme-shop">Acme Shop</a></li></ul>',
    );
  });

  test("a first item below depth 0 opens no extra list, but still closes its depth at the end", () => {
    expect(renderList([item("a", { depth: 1 })], unordered)).toEqual(
      "<ul><li>a</li></ul></li></ul>",
    );
  });

  test("escapes text that is not Markdown markup", () => {
    expect(renderList([item("a < b")], unordered)).toEqual("<ul><li>a &lt; b</li></ul>");
  });
});

describe("renderList errors", () => {
  test("does not throw for a list whose items are all at depth 0 with mixed tasks", () => {
    expect(() =>
      renderList(
        [
          item("a", { depth: 0, task: "open" }),
          item("b", { depth: 0, task: "done" }),
          item("c", { task: "none" }),
        ],
        unordered,
      ),
    ).not.toThrow();
  });
});

describe("renderList nested list tags", () => {
  test("nests a bullet under an ordered item inside an ol", () => {
    const stepItems = [item("step", { ordered: true }), item("detail", { depth: 1 })];
    expect(renderList(stepItems, { ordered: true, start: 1, links: noLinks })).toEqual(
      "<ol><li>step<ul><li>detail</li></ul></li></ol>",
    );
  });

  test("nests a numbered item under a bullet inside a ul", () => {
    const mixedItems = [item("a"), item("b", { depth: 1, ordered: true })];
    expect(renderList(mixedItems, unordered)).toEqual("<ul><li>a<ol><li>b</li></ol></li></ul>");
  });

  test("reopens a bullet list under a later depth-0 item with its own tag after an ordered nest", () => {
    const mixedItems = [
      item("a"),
      item("b", { depth: 1, ordered: true }),
      item("c"),
      item("d", { depth: 1 }),
    ];
    expect(renderList(mixedItems, unordered)).toEqual(
      "<ul><li>a<ol><li>b</li></ol></li><li>c<ul><li>d</li></ul></li></ul>",
    );
  });

  test("closes two nested levels with the tag each opened with", () => {
    const deepItems = [
      item("a"),
      item("b", { depth: 1 }),
      item("c", { depth: 2, ordered: true }),
      item("d"),
    ];
    expect(renderList(deepItems, unordered)).toEqual(
      "<ul><li>a<ul><li>b<ol><li>c</li></ol></li></ul></li><li>d</li></ul>",
    );
  });
});
