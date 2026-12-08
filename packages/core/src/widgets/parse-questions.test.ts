import { describe, expect, test } from "vite-plus/test";
import { parseQuestions } from "./parse-questions.ts";

describe("parseQuestions edges", () => {
  test("a null item is not a mapping", () => {
    expect(parseQuestions("- ~")).toEqual({ ok: false, error: ["question 1: must be a mapping"] });
  });

  test("a list item that is itself a list is not a mapping", () => {
    expect(parseQuestions("- [id, a]")).toEqual({
      ok: false,
      error: ["question 1: must be a mapping"],
    });
  });

  test("a valid question with every field keeps recommend and answer", () => {
    const body = [
      "- id: pick-one",
      "  ask: '  Which?  '",
      "  options: [alpha, beta, gamma]",
      "  recommend: gamma",
      "  answer: alpha",
      "- id: b2",
      "  ask: Second",
      "  options: [yes, no]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [
        {
          id: "pick-one",
          ask: "Which?",
          options: ["alpha", "beta", "gamma"],
          recommend: "gamma",
          answer: "alpha",
        },
        { id: "b2", ask: "Second", options: ["yes", "no"] },
      ],
    });
  });

  test("an answer of blank is left out even when blank is also an option", () => {
    const body = ["- id: a", "  ask: x", '  options: ["", p]', '  answer: ""'].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [{ id: "a", ask: "x", options: ["", "p"] }],
    });
  });

  test("an invalid id is not recorded, so a later valid item with the same text is not a duplicate", () => {
    const body = [
      "- id: Ab",
      "  ask: x",
      "  options: [p, q]",
      "- id: Ab",
      "  ask: x",
      "  options: [p, q]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: id must be lowercase letters, digits and -",
        "question 2: id must be lowercase letters, digits and -",
      ],
    });
  });

  test("a number option is an error, since String() would change how it was written", () => {
    const body = ["- id: version", "  ask: Which?", "  options: [1.9, 1.10]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: options must be text: quote a number or other value, as in "1"'],
    });
  });

  test("an infinite or not-a-number option is an options error", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [1, .inf]",
      "- id: b",
      "  ask: x",
      "  options: [1, .nan]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        'question 1: options must be text: quote a number or other value, as in "1"',
        'question 2: options must be text: quote a number or other value, as in "1"',
      ],
    });
  });

  test("a boolean or null option is still an options error", () => {
    const body = ["- id: a", "  ask: x", "  options: [true, false]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: options must be text: quote a number or other value, as in "1"'],
    });
  });

  test("a list of a non-string option is an options error, not a list of strings", () => {
    const body = ["- id: a", "  ask: x", "  options: [p, ~]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: options must be text: quote a number or other value, as in "1"'],
    });
  });

  test("an empty recommend string is an error, since it is not null", () => {
    const body = ["- id: a", "  ask: x", "  options: [p, q]", '  recommend: ""'].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ["question 1: recommend must be one of the options"],
    });
  });

  test("a question whose problems include an unknown key still reports every other problem", () => {
    const body = ["- id: a", "  ask: x", "  options: [p, q]", "  extra: 1", "  answer: z"].join(
      "\n",
    );
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ["question 1: answer must be one of the options", 'question 1: unknown key "extra"'],
    });
  });

  test("a valid id with a blank ask reports only the ask", () => {
    const body = ["- id: a", '  ask: "   "', "  options: [p, q]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ["question 1: ask must be text"],
    });
  });

  test("a bad id with a valid ask reports only the id", () => {
    const body = ["- id: Ab", "  ask: x", "  options: [p, q]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ["question 1: id must be lowercase letters, digits and -"],
    });
  });

  test("an unquoted number in answer or recommend says to quote it, when the quoted option matches", () => {
    const answer = ["- id: a", "  ask: x", '  options: ["1", "2"]', "  answer: 1"].join("\n");
    expect(parseQuestions(answer)).toEqual({
      ok: false,
      error: ['question 1: answer must be quoted text, as in "1"'],
    });
    const recommend = ["- id: a", "  ask: x", '  options: ["1", "2"]', "  recommend: 2"].join("\n");
    expect(parseQuestions(recommend)).toEqual({
      ok: false,
      error: ['question 1: recommend must be quoted text, as in "2"'],
    });
  });

  test("a list value in answer gets the plain error, not the quote hint", () => {
    const body = ["- id: a", "  ask: x", '  options: ["1", "2"]', "  answer: [1]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ["question 1: answer must be one of the options"],
    });
  });

  test("a top-level mapping is not a list", () => {
    expect(parseQuestions("id: a")).toEqual({
      ok: false,
      error: ["the body must be a list of questions"],
    });
  });
});
