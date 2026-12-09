import { expect, test } from "vite-plus/test";
import { newNoteText } from "./new-note-text.ts";

const noFrontmatterBody = "Body.\n";
const frontmatterBody = "---\ntitle: Existing\n---\nBody.\n";
const descriptionError =
  "Give the description in the form or in the frontmatter of the text, not both.";
const hooksError = "Give the hooks in the form or in the frontmatter of the text, not both.";

test("trims surrounding whitespace from the description before writing it", () => {
  expect(newNoteText(noFrontmatterBody, { description: "  Ops note  ", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops note"\n---\nBody.\n',
  });
});

test("a description that is only whitespace counts as empty and gives the body unchanged", () => {
  expect(newNoteText(noFrontmatterBody, { description: " \t ", hooks: [] })).toStrictEqual({
    ok: true,
    value: "Body.\n",
  });
});

test("an empty description with no hooks gives the body unchanged", () => {
  expect(newNoteText(noFrontmatterBody, { description: "", hooks: [] })).toStrictEqual({
    ok: true,
    value: "Body.\n",
  });
});

test("an empty body with an empty description and no hooks gives an empty text", () => {
  expect(newNoteText("", { description: "", hooks: [] })).toStrictEqual({ ok: true, value: "" });
});

test("the unchanged-body rule applies before the frontmatter check, so a body with frontmatter passes through", () => {
  expect(newNoteText(frontmatterBody, { description: "", hooks: [] })).toStrictEqual({
    ok: true,
    value: frontmatterBody,
  });
});

test("a non-empty description with a body that has frontmatter gives the description error", () => {
  expect(newNoteText(frontmatterBody, { description: "Ops note", hooks: [] })).toStrictEqual({
    ok: false,
    error: descriptionError,
  });
});

test("a description that is only whitespace is not non-empty, so hooks with frontmatter give the hooks error", () => {
  expect(newNoteText(frontmatterBody, { description: "   ", hooks: ["prompt"] })).toStrictEqual({
    ok: false,
    error: hooksError,
  });
});

test("hooks with a body that has frontmatter and no description give the hooks error", () => {
  expect(newNoteText(frontmatterBody, { description: "", hooks: ["session-start"] })).toStrictEqual(
    {
      ok: false,
      error: hooksError,
    },
  );
});

test("when both the description and the hooks are given with frontmatter, the description error comes first", () => {
  expect(
    newNoteText(frontmatterBody, { description: "Ops note", hooks: ["session-start"] }),
  ).toStrictEqual({ ok: false, error: descriptionError });
});

test("the description is written as JSON.stringify gives it, with quotes and newlines escaped", () => {
  expect(
    newNoteText(noFrontmatterBody, { description: '  Say "hi"\nthere  ', hooks: [] }),
  ).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Say \\"hi\\"\\nthere"\n---\nBody.\n',
  });
});

test("with no description, only the hooks line is written", () => {
  expect(newNoteText(noFrontmatterBody, { description: "", hooks: ["prompt"] })).toStrictEqual({
    ok: true,
    value: '---\nhooks: ["prompt"]\n---\nBody.\n',
  });
});

test("the hooks keep their given order and repeats", () => {
  expect(
    newNoteText(noFrontmatterBody, {
      description: "",
      hooks: ["subagent-start", "session-start", "subagent-start"],
    }),
  ).toStrictEqual({
    ok: true,
    value: '---\nhooks: ["subagent-start", "session-start", "subagent-start"]\n---\nBody.\n',
  });
});

test("the description line comes before the hooks line", () => {
  expect(
    newNoteText(noFrontmatterBody, { description: "Ops", hooks: ["session-start"] }),
  ).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops"\nhooks: ["session-start"]\n---\nBody.\n',
  });
});

test("the body follows the closing line unchanged, with no separator added", () => {
  expect(newNoteText("Line one\n\n  Line two  ", { description: "Ops", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops"\n---\nLine one\n\n  Line two  ',
  });
});

test("an empty body with a description gives only the frontmatter", () => {
  expect(newNoteText("", { description: "Ops", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops"\n---\n',
  });
});

test("a body whose opening --- is never closed has no frontmatter, so a description is written before it", () => {
  const unclosed = "---\ntitle: x\nno close\n";
  expect(newNoteText(unclosed, { description: "Desc", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Desc"\n---\n---\ntitle: x\nno close\n',
  });
});

test("a body whose opening --- is never closed has no frontmatter, so hooks are written before it", () => {
  const unclosed = "---\ntitle: x\nno close\n";
  expect(newNoteText(unclosed, { description: "", hooks: ["prompt"] })).toStrictEqual({
    ok: true,
    value: '---\nhooks: ["prompt"]\n---\n---\ntitle: x\nno close\n',
  });
});
