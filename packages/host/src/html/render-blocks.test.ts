import type { Block, LinkResolver } from "../blocks/block.ts";
import { describe, expect, test } from "vite-plus/test";
import { renderBlocks, renderMarkdown } from "./render-blocks.ts";

const links: LinkResolver = () => undefined;
const options = { links };

describe("renderBlocks", () => {
  test("heading slug drops punctuation and keeps unicode letters", () => {
    const blocks: Block[] = [{ kind: "heading", level: 3, text: "Café: 2 Plans" }];
    expect(renderBlocks(blocks, options)).toStrictEqual('<h3 id="café-2-plans">Café: 2 Plans</h3>');
  });

  test("heading with no letters or digits gets an empty id", () => {
    const blocks: Block[] = [{ kind: "heading", level: 1, text: "!!!" }];
    expect(renderBlocks(blocks, options)).toStrictEqual('<h1 id="">!!!</h1>');
  });

  test("paragraph inline markup is rendered", () => {
    const blocks: Block[] = [{ kind: "paragraph", text: "a **b** c" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<p>a <strong>b</strong> c</p>");
  });

  test("math tex with no special characters is unchanged", () => {
    const blocks: Block[] = [{ kind: "math", tex: "x^2" }];
    expect(renderBlocks(blocks, options)).toStrictEqual('<div class="math">x^2</div>');
  });

  test("code, zambil- alone is not a widget and gets a language class", () => {
    const blocks: Block[] = [{ kind: "code", language: "zambil-", code: "a" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre><code class="language-zambil-">a</code></pre>',
    );
  });

  test("code, mermaid is matched exactly, not by prefix", () => {
    const blocks: Block[] = [{ kind: "code", language: "mermaid-x", code: "a" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre><code class="language-mermaid-x">a</code></pre>',
    );
  });

  test("code, widget data-widget attribute is escaped", () => {
    const blocks: Block[] = [{ kind: "code", language: 'zambil-"x', code: "" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre class="zambil-widget" data-widget="zambil-&quot;x"><code></code></pre>',
    );
  });

  test("quote body is rendered as blocks, so a heading inside it gets an id", () => {
    const blocks: Block[] = [{ kind: "quote", body: "# Inner\n\nText" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<blockquote><h1 id="inner">Inner</h1>\n<p>Text</p></blockquote>',
    );
  });

  test("callout body with comment marks has them removed", () => {
    const blocks: Block[] = [
      { kind: "callout", type: "tip", title: "", fold: "none", body: "a %%x%% b" },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="tip"><div class="callout-title"></div>' +
        '<div class="callout-content"><p>a  b</p></div></div>',
    );
  });

  test("callout, type is escaped in data-callout", () => {
    const blocks: Block[] = [{ kind: "callout", type: 'a"b', title: "", fold: "none", body: "" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="a&quot;b"><div class="callout-title"></div>' +
        '<div class="callout-content"></div></div>',
    );
  });

  test("callout, title is rendered inline in both the plain and the foldable form", () => {
    const plain: Block[] = [
      { kind: "callout", type: "note", title: "T *x*", fold: "none", body: "" },
    ];
    const folded: Block[] = [
      { kind: "callout", type: "note", title: "T *x*", fold: "open", body: "" },
    ];
    expect(renderBlocks(plain, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><div class="callout-title">T <em>x</em></div>' +
        '<div class="callout-content"></div></div>',
    );
    expect(renderBlocks(folded, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><details open><summary class="callout-title">T <em>x</em></summary>' +
        '<div class="callout-content"></div></details></div>',
    );
  });

  test("callout, foldable body is rendered as blocks", () => {
    const blocks: Block[] = [
      { kind: "callout", type: "note", title: "", fold: "closed", body: "- a\n- b" },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><details><summary class="callout-title"></summary>' +
        '<div class="callout-content"><ul><li>a</li><li>b</li></ul></div></details></div>',
    );
  });

  test("table and list delegate and keep their own output", () => {
    const blocks: Block[] = [
      { kind: "list", ordered: false, start: 1, items: [{ text: "a", depth: 0, task: "none" }] },
      { kind: "table", header: ["H"], align: [], rows: [] },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      "<ul><li>a</li></ul>\n<table><thead><tr><th>H</th></tr></thead><tbody></tbody></table>",
    );
  });

  test("an unknown block kind throws instead of rendering nothing", () => {
    const unknown: Block = JSON.parse('{"kind":"bogus"}');
    expect(() => renderBlocks([unknown], options)).toThrow("unhandled");
  });
});

describe("renderMarkdown", () => {
  test("empty note gives the empty string", () => {
    expect(renderMarkdown("", options)).toStrictEqual("");
  });

  test("frontmatter only gives the empty string", () => {
    expect(renderMarkdown("---\ntitle: x\n---\n", options)).toStrictEqual("");
  });

  test("a note with no frontmatter keeps a leading --- rule as an hr", () => {
    expect(renderMarkdown("Hi\n\n---\n\nBye", options)).toStrictEqual(
      "<p>Hi</p>\n<hr>\n<p>Bye</p>",
    );
  });

  test("a raw HTML tag in a paragraph is escaped, not run", () => {
    expect(renderMarkdown("<script>x</script>", options)).toStrictEqual(
      "<p>&lt;script&gt;x&lt;/script&gt;</p>",
    );
  });
});
