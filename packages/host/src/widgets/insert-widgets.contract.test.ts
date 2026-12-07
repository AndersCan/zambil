import { expect, test } from "vite-plus/test";
import { insertWidgets } from "./insert-widgets.ts";
import { renderMarkdown } from "../html/render-blocks.ts";

const colourBody = [
  "- id: colour",
  "  ask: Pick a colour",
  "  options: [red, green, blue]",
  "  recommend: green",
].join("\n");

const sizeBody = ["- id: size", "  ask: Pick a size", "  options: [small, large]"].join("\n");

const escapedBody = [
  "- id: colour",
  '  ask: "Is 1 < 2 & \\"true\\"?"',
  "  options: [red, green]",
].join("\n");

const unparseableBody = "- id: [oops";

function questionsFence(body: string): string {
  return ["```zambil-questions", body, "```"].join("\n");
}

function renderNote(content: string): string {
  return renderMarkdown(content, { links: () => undefined });
}

function countMatches(text: string, pattern: RegExp): number {
  return (text.match(pattern) ?? []).length;
}

test("a closed questions block that parses is replaced by a form", () => {
  const content = `Intro note text.\n\n${questionsFence(colourBody)}\n`;
  const noteHtml = renderNote(content);
  expect(noteHtml).toMatch(/class="zambil-widget"/);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(withWidgets).not.toMatch(/class="zambil-widget"/);
  expect(withWidgets).toMatch(/<fieldset\b/);
});

test("all HTML outside the replaced pre is kept", () => {
  const content = `# Title\n\nIntro note text.\n\n${questionsFence(colourBody)}\n`;
  const noteHtml = renderNote(content);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(withWidgets).toMatch(/<h1[^>]*>Title<\/h1>/);
  expect(withWidgets).toMatch(/<p>Intro note text\.<\/p>/);
});

test("a questions block whose body does not parse stays a pre", () => {
  const content = `${questionsFence(unparseableBody)}\n`;
  const noteHtml = renderNote(content);
  expect(noteHtml).toMatch(/<pre class="zambil-widget"/);
  expect(insertWidgets(noteHtml, { content })).toStrictEqual(noteHtml);
});

test("an unclosed questions block stays a pre", () => {
  const openFence = ["```zambil-questions", colourBody].join("\n");
  const content = `${openFence}\n`;
  const noteHtml = renderNote(content);
  expect(noteHtml).toMatch(/<pre class="zambil-widget"/);
  expect(insertWidgets(noteHtml, { content })).toStrictEqual(noteHtml);
});

test("a zambil-other block stays a pre", () => {
  const content = "```zambil-other\nsome text\n```\n";
  const noteHtml = renderNote(content);
  expect(noteHtml).toMatch(/<pre class="zambil-widget"/);
  expect(insertWidgets(noteHtml, { content })).toStrictEqual(noteHtml);
});

test("a questions fence inside a quote stays a pre and does not shift a later block", () => {
  const fenceLines = questionsFence(colourBody).split("\n");
  const quotedLines = fenceLines.map((line) => `> ${line}`);
  const quotedFence = quotedLines.join("\n");
  const content = `${quotedFence}\n\n${questionsFence(colourBody)}\n`;
  const noteHtml = renderNote(content);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(countMatches(withWidgets, /<fieldset\b/g)).toStrictEqual(1);
  expect(withWidgets).toMatch(/<blockquote>[\s\S]*language-zambil-questions[\s\S]*<\/blockquote>/);
  expect(withWidgets).toMatch(/<\/blockquote>[\s\S]*<fieldset\b/);
});

test("two questions blocks are replaced in document order", () => {
  const content = `${questionsFence(colourBody)}\n\nBetween.\n\n${questionsFence(sizeBody)}\n`;
  const noteHtml = renderNote(content);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(withWidgets).not.toMatch(/class="zambil-widget"/);
  expect(withWidgets).toMatch(/q1-colour[\s\S]*q10-size/);
});

test("blocks with identical bodies take their pres in document order", () => {
  const content = `${questionsFence(colourBody)}\n\n${questionsFence(colourBody)}\n`;
  const noteHtml = renderNote(content);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(withWidgets).not.toMatch(/class="zambil-widget"/);
  expect(withWidgets).toMatch(/q1-colour[\s\S]*q8-colour/);
});

test("a body with characters to escape is replaced", () => {
  const content = `${questionsFence(escapedBody)}\n`;
  const noteHtml = renderNote(content);
  expect(noteHtml).toMatch(/&lt;/);
  const withWidgets = insertWidgets(noteHtml, { content });
  expect(withWidgets).not.toMatch(/class="zambil-widget"/);
  expect(withWidgets).toMatch(/<fieldset\b/);
});

test("a pre whose code is not escaped is not matched to its body", () => {
  const content = `${questionsFence(escapedBody)}\n`;
  const unescapedHtml = `<pre class="zambil-widget" data-widget="questions"><code>${escapedBody}</code></pre>`;
  expect(insertWidgets(unescapedHtml, { content })).toStrictEqual(unescapedHtml);
});

test("a pre whose code differs from the block body is left alone", () => {
  const noteHtml = renderNote(`${questionsFence(colourBody)}\n`);
  const content = `${questionsFence(sizeBody)}\n`;
  expect(insertWidgets(noteHtml, { content })).toStrictEqual(noteHtml);
});
