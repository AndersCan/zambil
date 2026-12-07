import type { Block, LinkResolver } from "../blocks/block.ts";
import { describe, expect, test } from "vite-plus/test";
import { renderBlocks, renderMarkdown } from "./render-blocks.ts";

const links: LinkResolver = () => undefined;
const options = { links };

describe("renderBlocks contract", () => {
  test("heading: <hN id=SLUG> with SLUG = headingSlug(text) and inline text", () => {
    const blocks: Block[] = [{ kind: "heading", level: 2, text: "Set up: Step 2!" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<h2 id="set-up-step-2">Set up: Step 2!</h2>',
    );
  });

  test("heading: the id is the slug of the text, the content is the escaped inline text", () => {
    const blocks: Block[] = [{ kind: "heading", level: 1, text: "Tom & Jerry" }];
    expect(renderBlocks(blocks, options)).toStrictEqual('<h1 id="tom-jerry">Tom &amp; Jerry</h1>');
  });

  test("paragraph: <p> with inline text, escaped", () => {
    const blocks: Block[] = [{ kind: "paragraph", text: "Tom & Jerry" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<p>Tom &amp; Jerry</p>");
  });

  test("rule: <hr>", () => {
    const blocks: Block[] = [{ kind: "rule" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<hr>");
  });

  test("list: delegates to renderList with ordered and start", () => {
    const blocks: Block[] = [
      {
        kind: "list",
        ordered: true,
        start: 3,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 0, ordered: true, task: "none" },
        ],
      },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual('<ol start="3"><li>a</li><li>b</li></ol>');
  });

  test("table: delegates to renderTable, align left applied to each column cell", () => {
    const blocks: Block[] = [
      {
        kind: "table",
        header: ["A", "B"],
        align: ["left", "none"],
        rows: [["x", "y"]],
      },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<table><thead><tr><th style="text-align:left">A</th><th>B</th></tr></thead>' +
        '<tbody><tr><td style="text-align:left">x</td><td>y</td></tr></tbody></table>',
    );
  });

  test('math: <div class="math"> with tex escaped (&, <, >, ", \')', () => {
    const blocks: Block[] = [{ kind: "math", tex: `a<b & "c" it's` }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="math">a&lt;b &amp; &quot;c&quot; it&#39;s</div>',
    );
  });

  test('code, language mermaid: <pre class="mermaid"> with code escaped', () => {
    const blocks: Block[] = [{ kind: "code", language: "mermaid", code: "graph TD\nA-->B" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre class="mermaid">graph TD\nA--&gt;B</pre>',
    );
  });

  test("code, language starting with zambil-: zambil-widget pre with data-widget", () => {
    const blocks: Block[] = [{ kind: "code", language: "zambil-chart", code: "x<y" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre class="zambil-widget" data-widget="zambil-chart"><code>x&lt;y</code></pre>',
    );
  });

  test("code, other non-empty language: language-LANG class", () => {
    const blocks: Block[] = [{ kind: "code", language: "ts", code: "a<b" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre><code class="language-ts">a&lt;b</code></pre>',
    );
  });

  test("code, language is escaped in the class attribute", () => {
    const blocks: Block[] = [{ kind: "code", language: 'x"y', code: "z" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<pre><code class="language-x&quot;y">z</code></pre>',
    );
  });

  test("code, empty language: plain <pre><code> with code escaped", () => {
    const blocks: Block[] = [{ kind: "code", language: "", code: "a<b" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<pre><code>a&lt;b</code></pre>");
  });

  test("quote: <blockquote> around renderMarkdown of the body", () => {
    const blocks: Block[] = [{ kind: "quote", body: "Hi there" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<blockquote><p>Hi there</p></blockquote>");
  });

  test("quote: empty body gives an empty blockquote", () => {
    const blocks: Block[] = [{ kind: "quote", body: "" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<blockquote></blockquote>");
  });

  test("callout, fold none: plain callout div structure with no whitespace", () => {
    const blocks: Block[] = [{ kind: "callout", type: "note", title: "", fold: "none", body: "" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><div class="callout-title"></div>' +
        '<div class="callout-content"></div></div>',
    );
  });

  test("callout, fold closed: details without open, summary as title", () => {
    const blocks: Block[] = [
      { kind: "callout", type: "note", title: "", fold: "closed", body: "" },
    ];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><details><summary class="callout-title"></summary>' +
        '<div class="callout-content"></div></details></div>',
    );
  });

  test("callout, fold open: details with open attribute", () => {
    const blocks: Block[] = [{ kind: "callout", type: "note", title: "", fold: "open", body: "" }];
    expect(renderBlocks(blocks, options)).toStrictEqual(
      '<div class="callout" data-callout="note"><details open><summary class="callout-title"></summary>' +
        '<div class="callout-content"></div></details></div>',
    );
  });

  test("blocks: each block's HTML joined with a newline", () => {
    const blocks: Block[] = [{ kind: "rule" }, { kind: "rule" }];
    expect(renderBlocks(blocks, options)).toStrictEqual("<hr>\n<hr>");
  });

  test("blocks: no blocks gives the empty string", () => {
    expect(renderBlocks([], options)).toStrictEqual("");
  });
});

describe("renderMarkdown contract", () => {
  test("drops the frontmatter before rendering", () => {
    expect(renderMarkdown("---\ntitle: x\n---\nHi there", options)).toStrictEqual(
      "<p>Hi there</p>",
    );
  });

  test("comments are not shown: %%...%% text is removed", () => {
    expect(renderMarkdown("Hi %%secret%% there", options)).toStrictEqual("<p>Hi  there</p>");
  });

  test("heading then paragraph: blocks joined with a newline", () => {
    expect(renderMarkdown("# Hi\n\nHi there", options)).toStrictEqual(
      '<h1 id="hi">Hi</h1>\n<p>Hi there</p>',
    );
  });

  test("nothing in the note is run: a fenced code block is shown escaped", () => {
    expect(renderMarkdown("```js\n<b>\n```", options)).toStrictEqual(
      '<pre><code class="language-js">&lt;b&gt;</code></pre>',
    );
  });
});
