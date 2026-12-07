import { expect, test } from "vite-plus/test";
import type { Question } from "@zambil/core/question";
import { questionsForm } from "./questions-form.ts";

const colourQuestion: Question = {
  id: "colour",
  ask: "Pick a colour",
  options: ["red", "green", "blue"],
  recommend: "green",
  answer: "blue",
};

const sizeQuestion: Question = {
  id: "size",
  ask: "Pick a size",
  options: ["small", "large"],
};

function countMatches(text: string, pattern: RegExp): number {
  return (text.match(pattern) ?? []).length;
}

// Splits the markup at each <input so one radio and its following label form one segment.
function radioSegmentWith(rendered: string, marker: RegExp): string | undefined {
  return rendered.split("<input").find((segment) => marker.test(segment));
}

test("renders one fieldset per question", () => {
  const rendered = questionsForm([colourQuestion, sizeQuestion], { line: 3 });
  expect(countMatches(rendered, /<fieldset\b/g)).toStrictEqual(2);
});

test("each fieldset is disabled", () => {
  const rendered = questionsForm([colourQuestion, sizeQuestion], { line: 3 });
  expect(countMatches(rendered, /<fieldset\b[^>]*\bdisabled\b/g)).toStrictEqual(2);
});

test("the ask is the legend of its fieldset", () => {
  const rendered = questionsForm([colourQuestion], { line: 3 });
  expect(rendered).toMatch(/<fieldset\b[^>]*>\s*<legend[^>]*>\s*Pick a colour\s*<\/legend>/);
});

test("one radio is rendered per option", () => {
  const rendered = questionsForm([colourQuestion, sizeQuestion], { line: 3 });
  expect(countMatches(rendered, /type=["']?radio/g)).toStrictEqual(5);
});

test("radio names are q<line>-<id>", () => {
  const rendered = questionsForm([colourQuestion], { line: 3 });
  expect(countMatches(rendered, /name="q3-colour"/g)).toStrictEqual(3);
});

test("the same question id on different lines gives different radio names", () => {
  const onLineThree = questionsForm([colourQuestion], { line: 3 });
  const onLineFour = questionsForm([colourQuestion], { line: 4 });
  expect(onLineThree).toMatch(/name="q3-colour"/);
  expect(onLineFour).toMatch(/name="q4-colour"/);
  expect(onLineFour).not.toMatch(/q3-colour/);
});

test("the answered option is checked", () => {
  const rendered = questionsForm([colourQuestion], { line: 3 });
  const checkedSegment = radioSegmentWith(rendered, /\bchecked\b/);
  expect(checkedSegment).toMatch(/blue/);
  expect(checkedSegment).not.toMatch(/green/);
});

test("a question without an answer has no checked radio", () => {
  const rendered = questionsForm([sizeQuestion], { line: 3 });
  expect(rendered).not.toMatch(/\bchecked\b/);
});

test("the recommended option is marked (recommended)", () => {
  const rendered = questionsForm([colourQuestion], { line: 3 });
  const markedSegment = radioSegmentWith(rendered, /\(recommended\)/);
  expect(markedSegment).toMatch(/green/);
  expect(markedSegment).not.toMatch(/blue/);
});

test("only the recommended option is marked (recommended)", () => {
  const rendered = questionsForm([colourQuestion, sizeQuestion], { line: 3 });
  expect(countMatches(rendered, /\(recommended\)/g)).toStrictEqual(1);
});

test("the ask escapes angle brackets and ampersands", () => {
  const riskyQuestion: Question = {
    id: "tags",
    ask: "<b>Tom & Jerry",
    options: ["yes", "no"],
  };
  const rendered = questionsForm([riskyQuestion], { line: 3 });
  expect(rendered).not.toMatch(/<b>Tom/);
  expect(rendered).toMatch(/&lt;b&gt;Tom &amp; Jerry/);
});

test("an option escapes angle brackets", () => {
  const riskyQuestion: Question = {
    id: "tags",
    ask: "Pick one",
    options: ["<i>x", "no"],
  };
  const rendered = questionsForm([riskyQuestion], { line: 3 });
  expect(rendered).not.toMatch(/<i>x/);
  expect(rendered).toMatch(/&lt;i&gt;x/);
});

test("a question id escapes double quotes in the radio name attribute", () => {
  const riskyQuestion: Question = {
    id: 'a"b',
    ask: "Pick one",
    options: ["yes", "no"],
  };
  const rendered = questionsForm([riskyQuestion], { line: 3 });
  expect(rendered).not.toMatch(/name="q3-a"/);
  expect(rendered).toMatch(/name="q3-a(?:&quot;|&#34;|&#x22;)b"/);
});

test("a question id escapes ampersands in the radio name attribute", () => {
  const riskyQuestion: Question = {
    id: "a&b",
    ask: "Pick one",
    options: ["yes", "no"],
  };
  const rendered = questionsForm([riskyQuestion], { line: 3 });
  expect(rendered).toMatch(/name="q3-a&amp;b"/);
});
