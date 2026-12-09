import { expect, test } from "vite-plus/test";
import { newNoteText } from "./new-note-text.ts";

const descriptionError =
  "Give the description in the form or in the frontmatter of the text, not both.";
const hooksError = "Give the hooks in the form or in the frontmatter of the text, not both.";

test("a description with a backslash is written with the backslash escaped", () => {
  expect(newNoteText("Body.\n", { description: "C:\\tmp", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "C:\\\\tmp"\n---\nBody.\n',
  });
});

test("a body with an unclosed opening line only gains the new frontmatter in front of it", () => {
  expect(newNoteText("---", { description: "", hooks: ["prompt"] })).toStrictEqual({
    ok: true,
    value: '---\nhooks: ["prompt"]\n---\n---',
  });
});

test("a body with a leading byte-order mark and frontmatter counts as having frontmatter", () => {
  const withBom = "\uFEFF---\ntitle: x\n---\nBody.\n";
  expect(newNoteText(withBom, { description: "", hooks: ["prompt"] })).toStrictEqual({
    ok: false,
    error: hooksError,
  });
});

test("a body with frontmatter and an all-whitespace description with no hooks passes through unchanged", () => {
  const frontmatterBody = "---\ntitle: Existing\n---\nBody.\n";
  expect(newNoteText(frontmatterBody, { description: " \n ", hooks: [] })).toStrictEqual({
    ok: true,
    value: frontmatterBody,
  });
});

test("a description with surrounding tabs still counts as given, so frontmatter gives the description error", () => {
  const frontmatterBody = "---\ntitle: Existing\n---\n";
  expect(newNoteText(frontmatterBody, { description: "\tOps\t", hooks: [] })).toStrictEqual({
    ok: false,
    error: descriptionError,
  });
});

test("a single hook is written alone in the hooks line with the body after the closing line", () => {
  expect(newNoteText("Body.\n", { description: "", hooks: ["subagent-start"] })).toStrictEqual({
    ok: true,
    value: '---\nhooks: ["subagent-start"]\n---\nBody.\n',
  });
});

test("the description and hooks are both written when the body is empty", () => {
  expect(newNoteText("", { description: "Ops", hooks: ["session-start"] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops"\nhooks: ["session-start"]\n---\n',
  });
});

test("a body with frontmatter and hooks but a whitespace description reports the hooks error", () => {
  const frontmatterBody = "---\ntitle: Existing\n---\nBody.\n";
  expect(
    newNoteText(frontmatterBody, { description: "  ", hooks: ["session-start"] }),
  ).toStrictEqual({ ok: false, error: hooksError });
});

test("an empty frontmatter block with no description and no hooks gives the body back", () => {
  expect(newNoteText("---\n---\n", { description: "", hooks: [] })).toStrictEqual({
    ok: true,
    value: "---\n---\n",
  });
});

test("a description with a body that has no frontmatter is written without an error", () => {
  expect(newNoteText("Body.\n", { description: "Ops", hooks: [] })).toStrictEqual({
    ok: true,
    value: '---\ndescription: "Ops"\n---\nBody.\n',
  });
});
