import { describe, expect, test } from "vite-plus/test";
import { renderDiff } from "./render-diff.ts";

describe("renderDiff", () => {
  test("a mix of kinds keeps the order and the prefixes", () => {
    expect(
      renderDiff([
        { kind: "removed", text: "old" },
        { kind: "added", text: "new" },
        { kind: "same", text: "kept" },
      ]),
    ).toStrictEqual(
      '<pre class="diff"><span class="removed">- old</span>\n' +
        '<span class="added">+ new</span>\n' +
        '<span class="same">  kept</span></pre>',
    );
  });

  test("a single line is one span with no newline", () => {
    expect(renderDiff([{ kind: "same", text: "x" }])).not.toMatch(/\n/);
  });

  test("quotes in text are escaped", () => {
    expect(renderDiff([{ kind: "added", text: `say "hi"` }])).toStrictEqual(
      '<pre class="diff"><span class="added">+ say &quot;hi&quot;</span></pre>',
    );
  });

  test("a line with a newline in its text is not split into two spans", () => {
    const html = renderDiff([{ kind: "same", text: "a\nb" }]);
    expect(html.match(/<span/g)).toHaveLength(1);
  });
});
