import { expect, test } from "vite-plus/test";
import { findWidgetBlocks } from "./find-widget-blocks.ts";
import { parseQuestions } from "./parse-questions.ts";
import { setAnswer } from "./set-answer.ts";

const body = ["- id: q1", "  ask: Pick one", "  options:", "    - Yes", "    - No"];

test("an existing empty answer line is replaced", () => {
  const content = ["# Note", "", "```zambil-questions", ...body, '  answer: ""', "```", ""].join(
    "\n",
  );
  expect(setAnswer(content, { line: 3, id: "q1", answer: "No" })).toStrictEqual({
    ok: true,
    value: ["# Note", "", "```zambil-questions", ...body, "  answer: No", "```", ""].join("\n"),
  });
});

test("an existing answer line in a CRLF file is replaced and keeps CRLF", () => {
  const content = ["# Note", "```zambil-questions", ...body, "  answer: No", "```", ""].join(
    "\r\n",
  );
  expect(setAnswer(content, { line: 2, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: ["# Note", "```zambil-questions", ...body, "  answer: Yes", "```", ""].join("\r\n"),
  });
});

test("a block with no closing fence is refused", () => {
  const content = ["# Note", "```zambil-questions", ...body].join("\n");
  expect(setAnswer(content, { line: 2, id: "q1", answer: "No" })).toStrictEqual({
    ok: false,
    error: "the zambil-questions block on line 2 has no closing fence",
  });
});

interface RoundTripOptions {
  options: string[];
  answer: string;
}

function blockBody(content: string): string {
  return findWidgetBlocks(content)[0]?.body ?? "";
}

function roundTrip(options: RoundTripOptions) {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    `  options: ${JSON.stringify(options.options)}`,
    "```",
    "",
  ].join("\n");
  const written = setAnswer(content, { line: 1, id: "a", answer: options.answer });
  if (!written.ok) return written;
  return parseQuestions(blockBody(written.value));
}

test.each([["true"], ["1"], ["2026-12-07"], ["null"], ["0x1F"]])(
  "answer %s round-trips",
  (answer) => {
    expect(roundTrip({ options: [answer, "other"], answer })).toEqual({
      ok: true,
      value: [{ id: "a", ask: "x", options: [answer, "other"], answer }],
    });
  },
);

test("an id-looking line in another question's block scalar is not the target", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: |",
    "    - id: b",
    "  options: [p, q]",
    "- id: b",
    "  ask: y",
    "  options: [p, q]",
    "```",
    "",
  ].join("\n");
  const written = setAnswer(content, { line: 1, id: "b", answer: "q" });
  expect(written.ok).toBe(true);
  if (!written.ok) return;
  expect(parseQuestions(blockBody(written.value))).toEqual({
    ok: true,
    value: [
      { id: "a", ask: "- id: b", options: ["p", "q"] },
      { id: "b", ask: "y", options: ["p", "q"], answer: "q" },
    ],
  });
});

test("a folded existing answer is replaced whole", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    "  options: [p, q]",
    "  answer: >-",
    "    p",
    "```",
    "",
  ].join("\n");
  const written = setAnswer(content, { line: 1, id: "a", answer: "q" });
  expect(written.ok && parseQuestions(blockBody(written.value))).toEqual({
    ok: true,
    value: [{ id: "a", ask: "x", options: ["p", "q"], answer: "q" }],
  });
});

test("a column-0 comment between keys does not duplicate answer", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    "# note",
    "  options: [p, q]",
    "  answer: p",
    "```",
    "",
  ].join("\n");
  const written = setAnswer(content, { line: 1, id: "a", answer: "q" });
  expect(written.ok && parseQuestions(blockBody(written.value))).toEqual({
    ok: true,
    value: [{ id: "a", ask: "x", options: ["p", "q"], answer: "q" }],
  });
});

test("LF block in a mixed file keeps LF", () => {
  const content = "# t\r\n\n```zambil-questions\n- id: a\n  ask: x\n  options: [p, q]\n```\n";
  const written = setAnswer(content, { line: 3, id: "a", answer: "q" });
  expect(written).toEqual({
    ok: true,
    value: content.replace("[p, q]\n", "[p, q]\n  answer: q\n"),
  });
});

test("the answer is written into the question with the given id, not the first one", () => {
  const content = [
    "```zambil-questions",
    ...body,
    "- id: q2",
    "  ask: Second",
    "  options:",
    "    - A",
    "    - B",
    "```",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "q2", answer: "B" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      ...body,
      "- id: q2",
      "  ask: Second",
      "  options:",
      "    - A",
      "    - B",
      "  answer: B",
      "```",
    ].join("\n"),
  });
});

test("a block with a problem is reported even when its answer is not an option", () => {
  expect(
    setAnswer(["```zambil-questions", "- 5", "```"].join("\n"), {
      line: 1,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: false,
    error: "the block has problems: question 1: must be a mapping",
  });
});

test("an answer written as JSON keeps other lines as they were", () => {
  const content = [
    "```zambil-questions",
    "- id: q1",
    "  ask: Pick one",
    "  options:",
    '    - "a+b"',
    "    - No",
    "```",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "q1", answer: "a+b" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - "a+b"',
      "    - No",
      '  answer: "a+b"',
      "```",
    ].join("\n"),
  });
});

test("a next question at the question's indent ends the place the answer goes", () => {
  const content = [
    "```zambil-questions",
    "- id: q1",
    "  ask: Pick one",
    "  options:",
    "    - Yes",
    "    - No",
    "- id: q2",
    "  ask: Second",
    "  options:",
    "    - A",
    "    - B",
    "```",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
      "- id: q2",
      "  ask: Second",
      "  options:",
      "    - A",
      "    - B",
      "```",
    ].join("\n"),
  });
});

test("a folded answer that ends the block keeps an indented closing fence", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    "  options: [p, q]",
    "  answer: >-",
    "    p",
    " ```",
    "",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "a", answer: "q" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "  answer: q",
      " ```",
      "",
    ].join("\n"),
  });
});

test("with no answer line, the answer goes before an indented closing fence", () => {
  const content = ["# Note", "```zambil-questions", ...body, " ```", ""].join("\n");
  expect(setAnswer(content, { line: 2, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: ["# Note", "```zambil-questions", ...body, "  answer: Yes", " ```", ""].join("\n"),
  });
});

test("a folded answer before other keys keeps those keys", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    "  answer: >-",
    "    p",
    "  options: [p, q]",
    "```",
    "",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "a", answer: "q" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      "- id: a",
      "  ask: x",
      "  answer: q",
      "  options: [p, q]",
      "```",
      "",
    ].join("\n"),
  });
});

test("a folded answer that ends the block keeps a closing fence indented three spaces", () => {
  const content = [
    "```zambil-questions",
    "- id: a",
    "  ask: x",
    "  options: [p, q]",
    "  answer: >-",
    "    p",
    "   ```",
    "",
  ].join("\n");
  expect(setAnswer(content, { line: 1, id: "a", answer: "q" })).toStrictEqual({
    ok: true,
    value: [
      "```zambil-questions",
      "- id: a",
      "  ask: x",
      "  options: [p, q]",
      "  answer: q",
      "   ```",
      "",
    ].join("\n"),
  });
});
