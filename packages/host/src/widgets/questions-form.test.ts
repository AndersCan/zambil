import { expect, test } from "vite-plus/test";
import type { Question } from "@zambil/core/question";
import { questionsForm } from "./questions-form.ts";

test("an unanswered question with no recommendation renders exact markup", () => {
  const question: Question = { id: "size", ask: "Pick a size", options: ["small", "large"] };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Pick a size</legend><label><input type="radio" name="q3-size" value="small"> small</label><label><input type="radio" name="q3-size" value="large"> large</label></fieldset>',
  );
});

test("no questions render an empty string", () => {
  expect(questionsForm([], { line: 3 })).toStrictEqual("");
});

test("a question without options renders only its legend", () => {
  const question: Question = { id: "empty", ask: "Nothing", options: [] };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Nothing</legend></fieldset>',
  );
});

test("an answer that matches no option checks nothing", () => {
  const question: Question = {
    id: "size",
    ask: "Pick a size",
    options: ["small", "large"],
    answer: "medium",
  };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Pick a size</legend><label><input type="radio" name="q3-size" value="small"> small</label><label><input type="radio" name="q3-size" value="large"> large</label></fieldset>',
  );
});

test("a recommendation that matches no option is not marked", () => {
  const question: Question = {
    id: "size",
    ask: "Pick a size",
    options: ["small", "large"],
    recommend: "medium",
  };
  expect(questionsForm([question], { line: 3 })).not.toMatch(/recommended/);
});

test("an option that is both answered and recommended is checked and marked", () => {
  const question: Question = {
    id: "size",
    ask: "Pick a size",
    options: ["small", "large"],
    recommend: "large",
    answer: "large",
  };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Pick a size</legend><label><input type="radio" name="q3-size" value="small"> small</label><label><input type="radio" name="q3-size" value="large" checked> large <span class="recommended">(recommended)</span></label></fieldset>',
  );
});

test("the answered option is checked and the recommended option is marked exactly", () => {
  const question: Question = {
    id: "size",
    ask: "Pick a size",
    options: ["small", "large"],
    recommend: "small",
    answer: "large",
  };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Pick a size</legend><label><input type="radio" name="q3-size" value="small"> small <span class="recommended">(recommended)</span></label><label><input type="radio" name="q3-size" value="large" checked> large</label></fieldset>',
  );
});

test("an option value escapes double quotes in the value and the label", () => {
  const question: Question = { id: "size", ask: "Pick", options: ['a"b'] };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Pick</legend><label><input type="radio" name="q3-size" value="a&quot;b"> a&quot;b</label></fieldset>',
  );
});

test("the ask escapes single quotes", () => {
  const question: Question = { id: "size", ask: "Don't", options: ["yes"] };
  expect(questionsForm([question], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>Don&#39;t</legend><label><input type="radio" name="q3-size" value="yes"> yes</label></fieldset>',
  );
});

test("questions are rendered in order", () => {
  const first: Question = { id: "one", ask: "First", options: ["a"] };
  const second: Question = { id: "two", ask: "Second", options: ["b"] };
  expect(questionsForm([first, second], { line: 3 })).toStrictEqual(
    '<fieldset class="question" disabled><legend>First</legend><label><input type="radio" name="q3-one" value="a"> a</label></fieldset><fieldset class="question" disabled><legend>Second</legend><label><input type="radio" name="q3-two" value="b"> b</label></fieldset>',
  );
});
