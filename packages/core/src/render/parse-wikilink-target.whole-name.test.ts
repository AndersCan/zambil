import { describe, expect, test } from "vite-plus/test";
import { loadRepo } from "../repo/load-repo.ts";
import { renderNote } from "./render-note.ts";
import { parseTargetInRepo } from "./parse-wikilink-target.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

const now = new Date(2026, 10, 27);

function loadFixture(files: Record<string, string>) {
  const loaded = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!loaded.ok) throw new Error(loaded.error.message);
  return loaded.value;
}

describe("parseTargetInRepo", () => {
  test("keeps a whole note name that contains # or |", () => {
    const repo = loadFixture({ "C# notes.md": "Body.\n" });
    expect(parseTargetInRepo("C# notes", repo)).toEqual({
      text: "C# notes",
      name: "C# notes",
      subpath: { kind: "whole" },
    });
  });

  test("still splits a heading or display text when no note has the whole name", () => {
    const repo = loadFixture({ "deploy.md": "# Steps\n\nRun it.\n" });
    const target = parseTargetInRepo("deploy#Steps|deploy it", repo);
    expect(target).toEqual({
      text: "deploy#Steps",
      name: "deploy",
      subpath: { kind: "heading", headings: ["Steps"], text: "#Steps" },
    });
  });
});

describe("renderNote with a note name that contains #", () => {
  test("shows the note named by the whole argument", () => {
    const repo = loadFixture({ "C# notes.md": "Body text.\n" });
    const rendered = renderNote(repo, { target: "C# notes", now, wording, reason: "load" });
    expect(rendered).toEqual({
      status: "shown",
      text: '<zambil-note name="C# notes" kind="note" reason="load" path="C# notes.md">\nBody text.\n</zambil-note>',
    });
  });
});
