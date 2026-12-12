import { defaultBudget, fitContext } from "./fit-context.ts";
import { describe, expect, test } from "vite-plus/test";
interface BlockOptions {
  size: number;
}

function block(name: string, options: BlockOptions) {
  const filler = "x".repeat(options.size);
  return {
    key: name,
    form: "content" as const,
    text: `${name}:${filler}`,
    pointer: `Read ${name}.`,
    version: "v1",
  };
}

const findMore = "Run zambil list.";

describe("fitContext", () => {
  test("adds each note once, in order, and puts a pointer in place of each note that does not fit", () => {
    const blocks = [
      block("a", { size: 10 }),
      block("b", { size: 500 }),
      block("a", { size: 10 }),
      block("c", { size: 10 }),
      block("d", { size: 10 }),
    ];
    const fitted = fitContext(blocks, { budget: { full: 30, total: 349 }, findMore });
    const shown = fitted.shown.map((shownBlock) => shownBlock.key);
    expect({ lines: fitted.text.split("\n"), shown }).toEqual({
      shown: ["a", "c"],
      lines: ["a:xxxxxxxxxx", "", "c:xxxxxxxxxx", "", "Read b.", "Read d."],
    });
    const tight = fitContext(blocks, { budget: { full: 30, total: 336 }, findMore });
    const none = fitContext(blocks, { budget: { full: 5, total: 300 }, findMore });
    expect([tight.text.split("\n").slice(4), none.text]).toEqual([
      ["Read b.", "<zambil-more>1 more note is not listed. Run zambil list.</zambil-more>"],
      "<zambil-more>4 more notes are not listed. Run zambil list.</zambil-more>",
    ]);
  });

  test("stays under the 10,000 characters that Claude Code shows in full, and is empty for no notes", () => {
    const blocks = [];
    for (let index = 0; index < 200; index += 1) {
      blocks.push(block(`note-${index}`, { size: 1500 }));
    }
    const { text } = fitContext(blocks, {
      budget: defaultBudget,
      findMore,
    });
    const empty = fitContext([], {
      budget: defaultBudget,
      findMore,
    });
    expect({ fits: text.length < 10_000, empty }).toEqual({
      fits: true,
      empty: { text: "", shown: [], offered: [] },
    });
  });
});
