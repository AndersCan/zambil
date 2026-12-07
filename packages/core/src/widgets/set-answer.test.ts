import { expect, test } from "vite-plus/test";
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

test("a block with no closing fence is edited up to the end of the file", () => {
  const content = ["# Note", "```zambil-questions", ...body].join("\n");
  expect(setAnswer(content, { line: 2, id: "q1", answer: "No" })).toStrictEqual({
    ok: true,
    value: ["# Note", "```zambil-questions", ...body, "  answer: No"].join("\n"),
  });
});

test("an unclosed block with a trailing newline keeps that newline", () => {
  const content = ["```zambil-questions", ...body, ""].join("\n");
  expect(setAnswer(content, { line: 1, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: ["```zambil-questions", ...body, "  answer: Yes", ""].join("\n"),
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

test("with no answer line, the answer goes before an indented closing fence", () => {
  const content = ["# Note", "```zambil-questions", ...body, " ```", ""].join("\n");
  expect(setAnswer(content, { line: 2, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: ["# Note", "```zambil-questions", ...body, "  answer: Yes", " ```", ""].join("\n"),
  });
});
