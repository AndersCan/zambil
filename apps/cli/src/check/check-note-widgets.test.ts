import { describe, expect, test } from "vite-plus/test";
import { checkNoteWidgets } from "./check-note-widgets.ts";
import type { Note } from "@zambil/core/note";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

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
  test("reports the problems of each note's widget blocks with its path", () => {
    const questions = "```zambil-questions\n- id: storage\n  ask: Where?\n  options: [a]\n```\n";
    const files = memoryRepoFiles("/repo", {
      "plan.md": `# Plan\n\n${questions}`,
      "clean.md": "No widgets.\n",
    });
    const problems = checkNoteWidgets([plainNote("plan.md"), plainNote("clean.md")], {
      root: "/repo",
      readText: (path) => files.io.readText(path),
    });
    expect(problems).toEqual([
      {
        severity: "error",
        path: "plan.md",
        message: "line 3: zambil-questions: question 1: options must list at least two choices",
      },
    ]);
  });

  test("skips a note that cannot be read, which the loader already reports", () => {
    const files = memoryRepoFiles("/repo", {});
    expect(
      checkNoteWidgets([plainNote("gone.md")], {
        root: "/repo",
        readText: (path) => files.io.readText(path),
      }),
    ).toEqual([]);
  });
});
