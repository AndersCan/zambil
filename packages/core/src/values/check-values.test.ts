import { describe, expect, test } from "vite-plus/test";
import { checkValues } from "./check-values.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const root = "/repo";
const now = new Date(2026, 11, 15);
const models = "---\ndescription: Models.\nvalues: true\n---\n## workhorse\nhaiku\n";

interface CheckNoteOptions {
  path: string;
}

function checkNote(files: Record<string, string>, options: CheckNoteOptions) {
  const { path } = options;
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, files) });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const note = loaded.value.notes.find((candidate) => candidate.path === path);
  if (note === undefined) throw new Error(`the note ${path} was not loaded`);
  const content = (files[path] ?? "").replace(/^---\n[\s\S]*?\n---\n/, "");
  return checkValues(note, { content, repo: loaded.value, now, cache: new Map() });
}

describe("checkValues", () => {
  test("a link to a missing key is a warning with the reason", () => {
    const files = {
      "models.md": models,
      "team.md": "---\ndescription: Team.\n---\nAsk [[models#nope]].\n",
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("a link to an existing key has no problem", () => {
    const files = {
      "models.md": models,
      "team.md": "---\ndescription: Team.\n---\nUse [[models#workhorse]].\n",
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("an embed of a missing key and a link in a code block are not reported", () => {
    const files = {
      "models.md": models,
      "team.md": "---\ndescription: Team.\n---\n![[models#nope]]\n```\n[[models#nope]]\n```\n",
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a missing target linked twice is reported once", () => {
    const files = {
      "models.md": models,
      "team.md": "---\ndescription: Team.\n---\n[[models#nope]] and [[models#nope]].\n",
    };
    expect(checkNote(files, { path: "team.md" })).toHaveLength(1);
  });

  test("a values note with a two-line key is an error and its body is not a link", () => {
    const files = {
      "vals.md": "---\ndescription: Vals.\nvalues: true\n---\n## key\na\nb\n",
    };
    expect(checkNote(files, { path: "vals.md" })).toEqual([
      {
        severity: "error",
        path: "vals.md",
        message: 'heading "key" has 2 lines; a value is one line of text',
      },
    ]);
  });

  test("a plain note with no links has no problems", () => {
    const files = { "plain.md": "---\ndescription: Plain.\n---\n# Plain\n" };
    expect(checkNote(files, { path: "plain.md" })).toEqual([]);
  });

  test("a link warning is one line, so a link cannot add a forged problem line to check output", () => {
    const linkFiles = {
      "models.md": "---\ndescription: Models.\nvalues: true\n---\n## workhorse\nhaiku\n",
      "team.md":
        "---\ndescription: Team.\n---\nSee [x](models.md#nope%0Aother.md:%20error:%20forged).\n",
    };
    const loaded = loadRepo(root, { files: memoryRepoFiles(root, linkFiles) });
    if (!loaded.ok) throw new Error("the memory repo did not load");
    const note = loaded.value.notes.find((candidate) => candidate.path === "team.md");
    if (note === undefined) throw new Error("team.md was not loaded");
    const content = "See [x](models.md#nope%0Aother.md:%20error:%20forged).\n";
    const problems = checkValues(note, {
      content,
      repo: loaded.value,
      now,
      cache: new Map(),
    });
    expect(problems).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message:
          '[[models#nope\\nother.md: error: forged]] points to no value: [[models]] has no heading "nope\\nother.md: error: forged"',
      },
    ]);
  });
});
