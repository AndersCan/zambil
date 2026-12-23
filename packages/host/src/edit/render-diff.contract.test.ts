import { describe, expect, test } from "vite-plus/test";
import type { DiffLine } from "@zambil/core/line-diff";
import { renderDiff } from "./render-diff.ts";

describe("renderDiff", () => {
  test("no lines give the no changes paragraph", () => {
    expect(renderDiff([])).toStrictEqual("<p>No changes.</p>");
  });

  test("a same line is a span with two leading spaces", () => {
    const lines: DiffLine[] = [{ kind: "same", text: "a" }];
    expect(renderDiff(lines)).toStrictEqual(
      '<pre class="diff"><span class="same">  a</span></pre>',
    );
  });

  test("a removed line is a span with a leading minus and a space", () => {
    const lines: DiffLine[] = [{ kind: "removed", text: "a" }];
    expect(renderDiff(lines)).toStrictEqual(
      '<pre class="diff"><span class="removed">- a</span></pre>',
    );
  });

  test("an added line is a span with a leading plus and a space", () => {
    const lines: DiffLine[] = [{ kind: "added", text: "b" }];
    expect(renderDiff(lines)).toStrictEqual(
      '<pre class="diff"><span class="added">+ b</span></pre>',
    );
  });

  test("lines are joined with a newline in order", () => {
    const lines: DiffLine[] = [
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "c" },
    ];
    expect(renderDiff(lines)).toStrictEqual(
      '<pre class="diff"><span class="same">  a</span>\n' +
        '<span class="removed">- b</span>\n' +
        '<span class="added">+ c</span></pre>',
    );
  });

  test("an empty line text is still a span with its prefix", () => {
    const lines: DiffLine[] = [{ kind: "same", text: "" }];
    expect(renderDiff(lines)).toStrictEqual('<pre class="diff"><span class="same">  </span></pre>');
  });

  test("angle brackets in text are escaped", () => {
    const html = renderDiff([{ kind: "added", text: "<b>x</b>" }]);
    expect(html).toMatch(/&lt;b&gt;x&lt;\/b&gt;/);
    expect(html).not.toMatch(/<b>/);
  });

  test("an ampersand in text is escaped once", () => {
    expect(renderDiff([{ kind: "same", text: "&lt;" }])).toMatch(/&amp;lt;/);
  });

  test("the prefix is not escaped and the text is", () => {
    expect(renderDiff([{ kind: "removed", text: "<" }])).toMatch(
      /<span class="removed">- &lt;<\/span>/,
    );
  });
});
