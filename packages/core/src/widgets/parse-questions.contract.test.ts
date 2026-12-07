import { describe, expect, test } from "vite-plus/test";
import { load, YAMLException } from "js-yaml";
import { parseQuestions } from "./parse-questions.ts";

function yamlReason(body: string): string {
  try {
    load(body);
  } catch (error: unknown) {
    if (error instanceof YAMLException) return error.reason;
    throw error;
  }
  throw new Error("the body parses, so it has no YAML error");
}

describe("parseQuestions", () => {
  test("YAML that does not parse gives one error holding js-yaml's reason", () => {
    const body = "- [a";
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [`not valid YAML: ${yamlReason(body)}`],
    });
  });

  test("an empty body is not a list, so it gives the one list error", () => {
    const notList = { ok: false, error: ["the body must be a list of questions"] };
    expect([parseQuestions(""), parseQuestions("   ")]).toEqual([notList, notList]);
  });

  test("a body that parses to something other than a list gives the one list error", () => {
    const notList = { ok: false, error: ["the body must be a list of questions"] };
    expect(["hello", "5", "a: 1", "~"].map((body) => parseQuestions(body))).toEqual([
      notList,
      notList,
      notList,
      notList,
    ]);
  });

  test("an empty list is a list with no questions and no problems", () => {
    expect(parseQuestions("[]")).toEqual({ ok: true, value: [] });
  });

  test("an item that is not a mapping gives only 'must be a mapping' under its number", () => {
    const body = ["- hello", "- 5", "- [a]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: must be a mapping",
        "question 2: must be a mapping",
        "question 3: must be a mapping",
      ],
    });
  });

  test("an id that is missing, not text, or not matching the pattern is an id error", () => {
    const body = [
      "- ask: x",
      "  options: [p, q]",
      "- id: Ab",
      "  ask: x",
      "  options: [p, q]",
      "- id: -a",
      "  ask: x",
      "  options: [p, q]",
      "- id: a_b",
      "  ask: x",
      "  options: [p, q]",
      '- id: ""',
      "  ask: x",
      "  options: [p, q]",
      "- id: 1",
      "  ask: x",
      "  options: [p, q]",
      '- id: "0"',
      "  ask: x",
      "  options: [p, q]",
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "- id: a-",
      "  ask: x",
      "  options: [p, q]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: id must be lowercase letters, digits and -",
        "question 2: id must be lowercase letters, digits and -",
        "question 3: id must be lowercase letters, digits and -",
        "question 4: id must be lowercase letters, digits and -",
        "question 5: id must be lowercase letters, digits and -",
        "question 6: id must be lowercase letters, digits and -",
      ],
    });
  });

  test("an id that an earlier item has is a duplicate error on each later item", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "- id: b",
      "  ask: x",
      "  options: [p, q]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 2: id "a" is used twice', 'question 3: id "a" is used twice'],
    });
  });

  test("an ask that is missing, not text, or blank after trimming is an ask error", () => {
    const body = [
      "- id: a",
      "  options: [p, q]",
      "- id: b",
      "  ask: 5",
      "  options: [p, q]",
      "- id: c",
      '  ask: ""',
      "  options: [p, q]",
      "- id: d",
      '  ask: "   "',
      "  options: [p, q]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: ask must be text",
        "question 2: ask must be text",
        "question 3: ask must be text",
        "question 4: ask must be text",
      ],
    });
  });

  test("options that are not a list of at least two strings give the choices error", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "- id: b",
      "  ask: x",
      "  options: p",
      "- id: c",
      "  ask: x",
      "  options: [p]",
      "- id: d",
      "  ask: x",
      "  options: []",
      "- id: e",
      "  ask: x",
      "  options: [p, true]",
      "- id: f",
      "  ask: x",
      "  options: [p, q]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: options must list at least two choices, each text or a number",
        "question 2: options must list at least two choices, each text or a number",
        "question 3: options must list at least two choices, each text or a number",
        "question 4: options must list at least two choices, each text or a number",
        "question 5: options must list at least two choices, each text or a number",
      ],
    });
  });

  test("options that list a string twice give an error naming that string", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q, p]",
      "- id: b",
      "  ask: x",
      "  options: [x, x]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: option "p" is listed twice', 'question 2: option "x" is listed twice'],
    });
  });

  test("a recommend that is not null and not an option is an error, and null or an option is not", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "  recommend: z",
      "- id: b",
      "  ask: x",
      "  options: [p, q]",
      "  recommend: 5",
      "- id: c",
      "  ask: x",
      "  options: [p, q]",
      '  recommend: ""',
      "- id: d",
      "  ask: x",
      "  options: [p, q]",
      "  recommend: null",
      "- id: e",
      "  ask: x",
      "  options: [p, q]",
      "  recommend: p",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: recommend must be one of the options",
        "question 2: recommend must be one of the options",
        "question 3: recommend must be one of the options",
      ],
    });
  });

  test("an answer that is not null, not blank, and not an option is an error", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "  answer: z",
      "- id: b",
      "  ask: x",
      "  options: [p, q]",
      "  answer: 5",
      "- id: c",
      "  ask: x",
      "  options: [p, q]",
      '  answer: ""',
      "- id: d",
      "  ask: x",
      "  options: [p, q]",
      "  answer: null",
      "- id: e",
      "  ask: x",
      "  options: [p, q]",
      "  answer: q",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: answer must be one of the options",
        "question 2: answer must be one of the options",
      ],
    });
  });

  test("each key other than the five known ones gives an unknown key error, in the item's key order", () => {
    const body = ["- zeta: 1", "  id: a", "  ask: x", "  options: [p, q]", "  alpha: 2"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: unknown key "zeta"', 'question 1: unknown key "alpha"'],
    });
  });

  test("every problem is listed by item in order, with each item's problems in rule order", () => {
    const body = [
      "- id: Ab",
      "  options: [a, a]",
      "  recommend: z",
      "  answer: q",
      "  color: red",
      "- id: a",
      "  ask: x",
      "  options: [p]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: id must be lowercase letters, digits and -",
        "question 1: ask must be text",
        'question 1: option "a" is listed twice',
        "question 1: recommend must be one of the options",
        "question 1: answer must be one of the options",
        'question 1: unknown key "color"',
        "question 2: options must list at least two choices, each text or a number",
      ],
    });
  });

  test("a valid item has its ask trimmed and no recommend or answer unless set", () => {
    const body = ["- id: a", '  ask: "  hi  "', "  options: [p, q]"].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [{ id: "a", ask: "hi", options: ["p", "q"] }],
    });
  });

  test("a recommend and an answer that are set are kept", () => {
    const body = ["- id: a", "  ask: x", "  options: [p, q]", "  recommend: q", "  answer: p"].join(
      "\n",
    );
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [{ id: "a", ask: "x", options: ["p", "q"], recommend: "q", answer: "p" }],
    });
  });

  test("a recommend of null and an answer of blank or null are left out of the question", () => {
    const body = [
      "- id: b",
      "  ask: y",
      "  options: [p, q]",
      "  recommend: null",
      '  answer: ""',
      "- id: c",
      "  ask: z",
      "  options: [p, q]",
      "  answer: null",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [
        { id: "b", ask: "y", options: ["p", "q"] },
        { id: "c", ask: "z", options: ["p", "q"] },
      ],
    });
  });

  test("a repeated option names the first string seen a second time, once per item", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q, q, p]",
      "- id: b",
      "  ask: x",
      "  options: [r, s, t, s, r]",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: ['question 1: option "q" is listed twice', 'question 2: option "s" is listed twice'],
    });
  });

  test("options compare exactly, so case and spaces make different choices", () => {
    const body = ["- id: a", "  ask: x", '  options: [p, P, " p", "p "]'].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [{ id: "a", ask: "x", options: ["p", "P", " p", "p "] }],
    });
  });

  test("a missing recommend or answer key counts as null and gives no problem", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "- id: b",
      "  ask: y",
      "  options: [p, q]",
      "  recommend: p",
      "- id: c",
      "  ask: z",
      "  options: [p, q]",
      "  answer: q",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: true,
      value: [
        { id: "a", ask: "x", options: ["p", "q"] },
        { id: "b", ask: "y", options: ["p", "q"], recommend: "p" },
        { id: "c", ask: "z", options: ["p", "q"], answer: "q" },
      ],
    });
  });

  test("when options fail their check, recommend and answer are not checked", () => {
    const body = [
      "- id: a",
      "  ask: x",
      "  options: p",
      "  recommend: z",
      "  answer: q",
      "- id: b",
      "  ask: x",
      "  options: [p, true]",
      "  recommend: z",
      "  answer: q",
      "- id: c",
      "  ask: x",
      "  options: [p, q]",
      "  recommend: z",
    ].join("\n");
    expect(parseQuestions(body)).toEqual({
      ok: false,
      error: [
        "question 1: options must list at least two choices, each text or a number",
        "question 2: options must list at least two choices, each text or a number",
        "question 3: recommend must be one of the options",
      ],
    });
  });
});
