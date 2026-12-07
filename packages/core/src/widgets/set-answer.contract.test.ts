import { expect, test } from "vite-plus/test";
import { setAnswer } from "./set-answer.ts";

interface TextOptions {
  eol?: string;
}

interface NoteOptions {
  fence?: string;
}

function text(lines: string[], options: TextOptions = {}): string {
  const eol = options.eol ?? "\n";
  return lines.join(eol) + eol;
}

function note(body: string[], options: NoteOptions = {}): string {
  return text(["# Note", "", options.fence ?? "```zambil-questions", ...body, "```"]);
}

const body1 = ["- id: q1", "  ask: Pick one", "  options:", "    - Yes", "    - No"];

test("line of a non-block line is an error", () => {
  expect(setAnswer(note(body1), { line: 1, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 1",
  });
});

test("line of a body line is an error", () => {
  expect(setAnswer(note(body1), { line: 4, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 4",
  });
});

test("line 0 is an error", () => {
  expect(setAnswer(note(body1), { line: 0, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 0",
  });
});

test("line of a zambil-other fence is an error", () => {
  expect(
    setAnswer(note(body1, { fence: "```zambil-other" }), { line: 3, id: "q1", answer: "Yes" }),
  ).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 3",
  });
});

test("line of a js fence is an error", () => {
  expect(
    setAnswer(note(body1, { fence: "```js" }), { line: 3, id: "q1", answer: "Yes" }),
  ).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 3",
  });
});

test("line of the closing fence is an error", () => {
  expect(setAnswer(note(body1), { line: 9, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "no zambil-questions block starts on line 9",
  });
});

test("an empty body is a block problem", () => {
  expect(setAnswer(note([]), { line: 3, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "the block has problems: the body must be a list of questions",
  });
});

test("a mapping body is a block problem", () => {
  expect(setAnswer(note(["ask: Pick one"]), { line: 3, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: "the block has problems: the body must be a list of questions",
  });
});

test("the first parseQuestions problem is the one reported", () => {
  expect(setAnswer(note(["- 5", "- id: Bad"]), { line: 3, id: "q1", answer: "Yes" })).toStrictEqual(
    {
      ok: false,
      error: "the block has problems: question 1: must be a mapping",
    },
  );
});

test("a duplicated id is a block problem", () => {
  expect(
    setAnswer(note([...body1, "- id: q1", "  ask: Again", "  options:", "    - A", "    - B"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: false,
    error: 'the block has problems: question 2: id "q1" is used twice',
  });
});

test("a block problem is reported before a missing id", () => {
  expect(
    setAnswer(note(["- id: q1", '  ask: "  "', "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "zzz",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: false,
    error: "the block has problems: question 1: ask must be text",
  });
});

test("an id with no question is an error", () => {
  expect(setAnswer(note(body1), { line: 3, id: "zzz", answer: "Yes" })).toStrictEqual({
    ok: false,
    error: 'no question "zzz"',
  });
});

test("an answer that is not an option is an error", () => {
  expect(setAnswer(note(body1), { line: 3, id: "q1", answer: "Maybe" })).toStrictEqual({
    ok: false,
    error: '"Maybe" is not an option of "q1"',
  });
});

test("a question not starting with - id: is an error", () => {
  expect(
    setAnswer(note(["- ask: Pick one", "  id: q1", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: false,
    error: 'question "q1" does not start with "- id:", so edit the note by hand',
  });
});

test("a missing id is reported before a non-option answer", () => {
  expect(setAnswer(note(body1), { line: 3, id: "zzz", answer: "Maybe" })).toStrictEqual({
    ok: false,
    error: 'no question "zzz"',
  });
});

test("a non-option answer is reported before a question not starting with - id:", () => {
  expect(
    setAnswer(note(["- ask: Pick one", "  id: q1", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Maybe",
    }),
  ).toStrictEqual({
    ok: false,
    error: '"Maybe" is not an option of "q1"',
  });
});

test("an existing answer line is replaced", () => {
  expect(
    setAnswer(note([...body1, "  answer: No"]), { line: 3, id: "q1", answer: "Yes" }),
  ).toStrictEqual({
    ok: true,
    value: note([...body1, "  answer: Yes"]),
  });
});

test("with no answer line, one is inserted after the question's last line at the body end", () => {
  expect(setAnswer(note(body1), { line: 3, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: note([...body1, "  answer: Yes"]),
  });
});

test("the inserted line goes before blank lines that precede the next question", () => {
  expect(
    setAnswer(
      note([
        "- id: q1",
        "  ask: Pick one",
        "  options:",
        "    - Yes",
        "    - No",
        "",
        "- id: q2",
        "  ask: Second",
        "  options:",
        "    - A",
        "    - B",
      ]),
      { line: 3, id: "q1", answer: "Yes" },
    ),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
      "",
      "- id: q2",
      "  ask: Second",
      "  options:",
      "    - A",
      "    - B",
    ]),
  });
});

test("blank lines inside a question do not end it", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
    ]),
  });
});

test("an answer line after a blank line inside the question is replaced", () => {
  expect(
    setAnswer(
      note([
        "- id: q1",
        "  ask: Pick one",
        "  options:",
        "    - Yes",
        "    - No",
        "",
        "  answer: No",
      ]),
      { line: 3, id: "q1", answer: "Yes" },
    ),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "",
      "  answer: Yes",
    ]),
  });
});

test("the whole existing answer line is replaced, spacing included", () => {
  expect(
    setAnswer(note([...body1, "  answer:   No  "]), { line: 3, id: "q1", answer: "Yes" }),
  ).toStrictEqual({
    ok: true,
    value: note([...body1, "  answer: Yes"]),
  });
});

test("a single-quoted id matches", () => {
  expect(
    setAnswer(note(["- id: 'q1'", "  ask: Pick one", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: 'q1'",
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
    ]),
  });
});

test("a double-quoted id matches", () => {
  expect(
    setAnswer(note(['- id: "q1"', "  ask: Pick one", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      '- id: "q1"',
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
    ]),
  });
});

test("trailing spaces after the id are allowed", () => {
  expect(
    setAnswer(note(["- id: q1   ", "  ask: Pick one", "  options:", "    - Yes", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1   ",
      "  ask: Pick one",
      "  options:",
      "    - Yes",
      "    - No",
      "  answer: Yes",
    ]),
  });
});

test("an indented question gets its answer line at its indent plus two spaces", () => {
  expect(
    setAnswer(
      note([
        "  - id: q1",
        "    ask: Pick one",
        "    options:",
        "      - Yes",
        "      - No",
        "  - id: q2",
        "    ask: Second",
        "    options:",
        "      - A",
        "      - B",
      ]),
      { line: 3, id: "q1", answer: "Yes" },
    ),
  ).toStrictEqual({
    ok: true,
    value: note([
      "  - id: q1",
      "    ask: Pick one",
      "    options:",
      "      - Yes",
      "      - No",
      "    answer: Yes",
      "  - id: q2",
      "    ask: Second",
      "    options:",
      "      - A",
      "      - B",
    ]),
  });
});

test("the block opening on the given line is the one edited", () => {
  const content = text([
    "# Note",
    "",
    "```zambil-questions",
    ...body1,
    "```",
    "",
    "```zambil-questions",
    ...body1,
    "  answer: No",
    "```",
  ]);
  expect(setAnswer(content, { line: 11, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: text([
      "# Note",
      "",
      "```zambil-questions",
      ...body1,
      "```",
      "",
      "```zambil-questions",
      ...body1,
      "  answer: Yes",
      "```",
    ]),
  });
});

test("an answer matching the allowed characters is written as is", () => {
  expect(
    setAnswer(
      note([
        "- id: q1",
        "  ask: Pick one",
        "  options:",
        "    - Option 1.2 (beta)/x_y-z",
        "    - No",
      ]),
      {
        line: 3,
        id: "q1",
        answer: "Option 1.2 (beta)/x_y-z",
      },
    ),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - Option 1.2 (beta)/x_y-z",
      "    - No",
      "  answer: Option 1.2 (beta)/x_y-z",
    ]),
  });
});

test("an answer ending in a space is written as a JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", '    - "Yes "', "    - No"]), {
      line: 3,
      id: "q1",
      answer: "Yes ",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - "Yes "',
      "    - No",
      '  answer: "Yes "',
    ]),
  });
});

test("an answer starting with a space is written as a JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", '    - " Yes"', "    - No"]), {
      line: 3,
      id: "q1",
      answer: " Yes",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - " Yes"',
      "    - No",
      '  answer: " Yes"',
    ]),
  });
});

test("an answer with a colon is written as a JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", '    - "a: b"', "    - No"]), {
      line: 3,
      id: "q1",
      answer: "a: b",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - "a: b"',
      "    - No",
      '  answer: "a: b"',
    ]),
  });
});

test("an answer starting with a dash is written as a JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", '    - "-x"', "    - No"]), {
      line: 3,
      id: "q1",
      answer: "-x",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - "-x"',
      "    - No",
      '  answer: "-x"',
    ]),
  });
});

test("an answer with a character outside the allowed set is written as a JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", "    - a+b", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "a+b",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - a+b",
      "    - No",
      '  answer: "a+b"',
    ]),
  });
});

test("a non-ASCII answer is written as a JSON string without escaping", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", "    - café", "    - No"]), {
      line: 3,
      id: "q1",
      answer: "café",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - café",
      "    - No",
      '  answer: "café"',
    ]),
  });
});

test("an answer with double quotes is written as an escaped JSON string", () => {
  expect(
    setAnswer(
      note(["- id: q1", "  ask: Pick one", "  options:", "    - 'say \"hi\"'", "    - No"]),
      {
        line: 3,
        id: "q1",
        answer: 'say "hi"',
      },
    ),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      "    - 'say \"hi\"'",
      "    - No",
      '  answer: "say \\"hi\\""',
    ]),
  });
});

test("an empty answer is written as an empty JSON string", () => {
  expect(
    setAnswer(note(["- id: q1", "  ask: Pick one", "  options:", '    - ""', "    - No"]), {
      line: 3,
      id: "q1",
      answer: "",
    }),
  ).toStrictEqual({
    ok: true,
    value: note([
      "- id: q1",
      "  ask: Pick one",
      "  options:",
      '    - ""',
      "    - No",
      '  answer: ""',
    ]),
  });
});

test("an inserted line uses \\r\\n in a file with \\r\\n line ends", () => {
  expect(
    setAnswer(note(body1).replace(/\n/g, "\r\n"), { line: 3, id: "q1", answer: "Yes" }),
  ).toStrictEqual({
    ok: true,
    value: text(["# Note", "", "```zambil-questions", ...body1, "  answer: Yes", "```"], {
      eol: "\r\n",
    }),
  });
});

test("a file without a final newline keeps it absent", () => {
  const content = ["# Note", "", "```zambil-questions", ...body1, "  answer: No", "```"].join("\n");
  expect(setAnswer(content, { line: 3, id: "q1", answer: "Yes" })).toStrictEqual({
    ok: true,
    value: ["# Note", "", "```zambil-questions", ...body1, "  answer: Yes", "```"].join("\n"),
  });
});
