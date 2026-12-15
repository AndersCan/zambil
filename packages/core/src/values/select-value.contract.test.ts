import { describe, expect, test } from "vite-plus/test";
import { parseWikilinkTarget } from "../render/parse-wikilink-target.ts";
import { scanLines } from "../render/scan-lines.ts";
import { selectValue, valuesNoteProblems } from "./select-value.ts";

const fence = "```";
function subpathOf(target: string) {
  return parseWikilinkTarget(target).subpath;
}

function noValue(title: string) {
  return `heading ${title} has no value; a value is one line of text`;
}

function noName(title: string) {
  return `heading ${title} has no name a link can use`;
}

function cannotBeReached(title: string) {
  return `heading ${title} cannot be reached; a link to it finds an earlier heading`;
}

describe("selectValue", () => {
  test("a whole subpath gives other", () => {
    const lines = scanLines("## Workhorse\nclaude-x");
    expect(selectValue(lines, subpathOf("models"))).toEqual({ kind: "other" });
  });

  test("a block subpath gives other", () => {
    const lines = scanLines("## Workhorse\nclaude-x ^wh");
    expect(selectValue(lines, subpathOf("models#^wh"))).toEqual({ kind: "other" });
  });

  test("a heading subpath that matches no heading gives missing", () => {
    const lines = scanLines("## Workhorse\nclaude-x");
    expect(selectValue(lines, subpathOf("models#Nope"))).toEqual({ kind: "missing" });
  });

  test("a heading subpath matches a heading whose title differs only in letter case", () => {
    const lines = scanLines("## Workhorse\nclaude-x");
    expect(selectValue(lines, subpathOf("models#workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a heading subpath matches a title whose colon headingKey drops", () => {
    const lines = scanLines("## Claude: Opus\nx");
    expect(selectValue(lines, subpathOf("models#Claude Opus"))).toEqual({
      kind: "value",
      text: "x",
    });
  });

  test("a heading subpath finds the first of two headings with the same title", () => {
    const lines = scanLines("## Tier\nA\n## Tier\nB");
    expect(selectValue(lines, subpathOf("models#Tier"))).toEqual({ kind: "value", text: "A" });
  });

  test("a nested heading subpath finds the heading under its parent", () => {
    const lines = scanLines("# Models\n## Workhorse\nclaude-x\n# Other\n## Workhorse\ny");
    expect(selectValue(lines, subpathOf("models#Models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a nested heading subpath misses a heading that is under another parent", () => {
    const lines = scanLines("# Models\nx\n# Other\n## Workhorse\ny");
    expect(selectValue(lines, subpathOf("models#Models#Workhorse"))).toEqual({ kind: "missing" });
  });

  test("a section holding a sub-heading gives other", () => {
    const lines = scanLines("## Workhorse\nclaude-x\n### Detail\ny");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({ kind: "other" });
  });

  test("a section ends at a heading of the same level, which is not in the value", () => {
    const lines = scanLines("## Workhorse\nclaude-x\n## Next\ny");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a section ends at a heading of a higher level", () => {
    const lines = scanLines("## Workhorse\nclaude-x\n# Next\ny");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a block id at the end of a body line is removed from the value", () => {
    const lines = scanLines("## Workhorse\nclaude-x ^wh");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a body line that is blank after trim is dropped", () => {
    const lines = scanLines("## Workhorse\n\n   \nclaude-x\n");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("a %% comment is not part of the body", () => {
    const lines = scanLines("## Workhorse\n%% hidden %%\nclaude-x");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("an HTML comment is an ordinary text line", () => {
    const lines = scanLines("## Workhorse\n<!-- note -->");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "<!-- note -->",
    });
  });

  test("an indented line counts as text and is trimmed", () => {
    const lines = scanLines("## Workhorse\n    claude-x");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "claude-x",
    });
  });

  test("inline Markdown and links in a value are kept as written", () => {
    const lines = scanLines("## Workhorse\n**claude** [[models]]");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: "**claude** [[models]]",
    });
  });

  test("a value has no length limit", () => {
    const long = "x".repeat(300);
    const lines = scanLines(`## Workhorse\n${long}`);
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "value",
      text: long,
    });
  });

  test("a body holding a code line gives invalid with the code reason", () => {
    const lines = scanLines(`## Workhorse\n${fence}\nx\n${fence}`);
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" holds code; a value is one line of text',
    });
  });

  test("the code check runs before the line count", () => {
    const lines = scanLines(`## Workhorse\na\nb\n${fence}\nc\n${fence}`);
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" holds code; a value is one line of text',
    });
  });

  test("an empty body gives invalid with the no-value reason", () => {
    const lines = scanLines("## Workhorse");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" has no value; a value is one line of text',
    });
  });

  test("a body of only blank lines is empty", () => {
    const lines = scanLines("## Workhorse\n  \n## Next\nx");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" has no value; a value is one line of text',
    });
  });

  test("a body of two text lines gives invalid with the count", () => {
    const lines = scanLines("## Workhorse\na\nb");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" has 2 lines; a value is one line of text',
    });
  });

  test("blank lines are not counted in the line count", () => {
    const lines = scanLines("## Workhorse\na\n\n  \nb");
    expect(selectValue(lines, subpathOf("models#Workhorse"))).toEqual({
      kind: "invalid",
      reason: 'heading "Workhorse" has 2 lines; a value is one line of text',
    });
  });

  test("the reason quotes the heading title with JSON.stringify", () => {
    const lines = scanLines('## "top-tier"');
    expect(selectValue(lines, subpathOf('models#"top-tier"'))).toEqual({
      kind: "invalid",
      reason: 'heading "\\"top-tier\\"" has no value; a value is one line of text',
    });
  });
});

describe("valuesNoteProblems", () => {
  test("lines with no heading give no problems", () => {
    expect(valuesNoteProblems(scanLines("just text\n\nmore"))).toEqual([]);
  });

  test("a heading that holds sub-headings adds nothing", () => {
    expect(valuesNoteProblems(scanLines("# Models\n## Workhorse\nclaude-x"))).toEqual([]);
  });

  test("text before the first heading adds nothing", () => {
    expect(valuesNoteProblems(scanLines("intro\n\n## Workhorse\nclaude-x"))).toEqual([]);
  });

  test("a key whose title has no name a link can use is reported once, not for its body", () => {
    const lines = scanLines("## :\na\nb");
    expect(valuesNoteProblems(lines)).toEqual([noName('":"')]);
  });

  test("a duplicate heading is reported as cannot be reached, once, and not for its empty body", () => {
    const lines = scanLines("## Workhorse\nclaude-a\n## Workhorse");
    expect(valuesNoteProblems(lines)).toEqual([cannotBeReached('"Workhorse"')]);
  });

  test("a repeated title under a different parent is reachable", () => {
    const lines = scanLines("# Models\n## Workhorse\nclaude-a\n# Other\n## Workhorse\nclaude-b");
    expect(valuesNoteProblems(lines)).toEqual([]);
  });

  test("a heading shadowed by an earlier heading of the same name is reported", () => {
    const lines = scanLines("# Models\n## Workhorse\nclaude-a\n# Workhorse\nclaude-b");
    expect(valuesNoteProblems(lines)).toEqual([cannotBeReached('"Workhorse"')]);
  });

  test("problems come in the line order of their headings", () => {
    const lines = scanLines("## Beta\n\n## Alpha\na\nb");
    expect(valuesNoteProblems(lines)).toEqual([
      'heading "Beta" has no value; a value is one line of text',
      'heading "Alpha" has 2 lines; a value is one line of text',
    ]);
  });

  test("a key whose body holds code gives the code reason", () => {
    const lines = scanLines(`## Workhorse\n${fence}\nx\n${fence}`);
    expect(valuesNoteProblems(lines)).toEqual([
      'heading "Workhorse" holds code; a value is one line of text',
    ]);
  });

  test("a key with one text line adds nothing", () => {
    expect(valuesNoteProblems(scanLines("## Workhorse\nclaude-x"))).toEqual([]);
  });

  test("the no-value reason quotes the title with JSON.stringify", () => {
    const lines = scanLines('## "top-tier"');
    expect(valuesNoteProblems(lines)).toEqual([noValue('"\\"top-tier\\""')]);
  });

  test("a line holding only a block id is dropped and not counted", () => {
    const lines = scanLines("## workhorse\nhaiku\n^wh");
    expect(selectValue(lines, subpathOf("models#workhorse"))).toEqual({
      kind: "value",
      text: "haiku",
    });
  });
});
