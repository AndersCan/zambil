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
      {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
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

describe("notes from real use", () => {
  function resolveNoteLink(noteName: string): string | undefined {
    return noteName === "My Note" || noteName === "Note" ? `/n/${noteName}` : undefined;
  }

  function renderNote(markdown: string): string {
    return renderMarkdown(markdown, { links: resolveNoteLink });
  }

  const xssPayloads = [
    "[x](javascript:alert(1))",
    "[x]( JaVaScRiPt:alert(1))",
    "[x](java\tscript:alert(1))",
    "[x](\u0001javascript:alert(1))",
    "[x](data:text/html,<script>)",
    "[x](vbscript:x)",
    "[x](&#106;avascript:alert(1))",
    '![a"onerror=alert(1)](x.png)',
    '[[a"><img src=x onerror=1>]]',
    '[[Note#"><b>|y]]',
    '```js" onclick="x\nc\n```',
    '```zambil-"><script>\nx\n```',
    '> [!x"onclick=1]\n> b',
    '# a"><script>',
    '#tag"x',
    "- [x] <script>",
    "| a<b> |\n|---|\n| <i> |",
    "`<script>`",
    "$<script>$",
    "$$\n</div><script>\n$$",
    '![[a"b]]',
    '[<img>](https://x"y)',
  ];

  test("a price range like $5-$10 is plain text, not math", () => {
    expect(renderNote("Costs $5-$10 per month")).toStrictEqual("<p>Costs $5-$10 per month</p>");
  });

  test("prices in parentheses are plain text, not math", () => {
    expect(renderNote("Pick ($5) or ($10)")).toStrictEqual("<p>Pick ($5) or ($10)</p>");
  });

  test("bullets nested under a numbered item stay bullets", () => {
    expect(renderNote("1. step\n   - detail")).toStrictEqual(
      "<ol><li>step<ul><li>detail</li></ul></li></ol>",
    );
  });

  test("a numbered item beside a bullet at the same nested depth starts its own list", () => {
    expect(renderNote("- a\n  - b\n  1. c")).toStrictEqual(
      "<ul><li>a<ul><li>b</li></ul><ol><li>c</li></ol></li></ul>",
    );
  });

  test("a numbered item beside a bullet at a deeper indent starts its own list", () => {
    expect(renderNote("- a\n    - b\n  1. c")).toStrictEqual(
      "<ul><li>a<ul><li>b</li></ul><ol><li>c</li></ol></li></ul>",
    );
  });

  test("a tag on the second line of a paragraph is a tag", () => {
    expect(renderNote("first line\n#todo")).toStrictEqual(
      '<p>first line<br>\n<span class="tag">#todo</span></p>',
    );
  });

  test("an obsidian link with %20 resolves to the note", () => {
    expect(renderNote("[x](My%20Note.md)")).toStrictEqual(
      '<p><a class="internal-link" href="/n/My Note">x</a></p>',
    );
  });

  test("an obsidian link with a heading resolves to the note", () => {
    expect(renderNote("[x](Note.md#Intro)")).toStrictEqual(
      '<p><a class="internal-link" href="/n/Note#intro">x</a></p>',
    );
  });

  test("a url with parentheses keeps its closing paren", () => {
    expect(renderNote("[w](https://en.wikipedia.org/wiki/Foo_(bar))")).toStrictEqual(
      '<p><a href="https://en.wikipedia.org/wiki/Foo_(bar)">w</a></p>',
    );
  });

  test("triple-asterisk bold italic renders strong", () => {
    expect(renderNote("***hi***")).toStrictEqual("<p><em><strong>hi</strong></em></p>");
  });

  test("a protocol-relative image does not render an img", () => {
    expect(renderNote("![x](//evil.example/p.png)")).toStrictEqual("<p>x</p>");
  });

  test("a protocol-relative link does not render an anchor", () => {
    expect(renderNote("[x](\\\\evil.example)")).toStrictEqual("<p>x</p>");
  });

  test.each(xssPayloads)("xss payload %j renders no executable or raw markup", (payload) => {
    expect(renderNote(payload)).not.toMatch(
      /<script|<img src=x|<[^>]*\son\w+=|href="\s*(javascript|data|vbscript)|<b>|<i>/i,
    );
  });
});

test("a zambil- fence inside a quote is plain code, not a widget", () => {
  const html = renderMarkdown("> ```zambil-questions\n> - id: a\n> ```", {
    links: () => undefined,
  });
  expect(html).toStrictEqual(
    '<blockquote><pre><code class="language-zambil-questions">- id: a</code></pre></blockquote>',
  );
});

test("a quote nested 4000 deep renders without throwing, and its text is present", () => {
  const marks = ">".repeat(4000);
  const html = renderMarkdown(`${marks} deep text`, { links: () => undefined });
  expect(html.split("<blockquote>")).toHaveLength(102);
  expect(html.split("</blockquote>")).toHaveLength(102);
  expect(html).toMatch(/<p>(?:&gt;)+ deep text<\/p>/);
});

test("a quote nested 3 deep renders as nested blockquotes", () => {
  const html = renderMarkdown("> > > deep", { links: () => undefined });
  expect(html).toStrictEqual(
    "<blockquote><blockquote><blockquote><p>deep</p></blockquote></blockquote></blockquote>",
  );
});
