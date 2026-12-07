import { describe, expect, test } from "vite-plus/test";
import { checkNoteWidgets } from "./check-note-widgets.ts";
import type { Note } from "@zambil/core/note";
import { writeTestRepo } from "@zambil/core/write-test-repo";

function plainNote(path: string): Note {
  const name = path.replace(/\.md$/, "");
  const fields = {
    name,
    path,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
  };
  return { ...fields, kind: "note", expiry: { kind: "never" }, properties: {} };
}

describe("checkNoteWidgets", () => {
  test("reports the problems of each note's widget blocks with its path", async () => {
    const questions = "```zambil-questions\n- id: storage\n  ask: Where?\n  options: [a]\n```\n";
    const root = await writeTestRepo({
      "plan.md": `# Plan\n\n${questions}`,
      "clean.md": "No widgets.\n",
    });
    const problems = checkNoteWidgets([plainNote("plan.md"), plainNote("clean.md")], { root });
    expect(problems).toEqual([
      {
        severity: "error",
        path: "plan.md",
        message:
          "line 3: zambil-questions: question 1: options must list at least two choices, each text or a number",
      },
    ]);
  });

  test("skips a note that cannot be read, which the loader already reports", async () => {
    const root = await writeTestRepo({});
    expect(checkNoteWidgets([plainNote("gone.md")], { root })).toEqual([]);
  });
});
