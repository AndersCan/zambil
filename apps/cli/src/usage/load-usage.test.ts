import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { indexNames } from "@zambil/core/index-names";
import { loadUsage } from "./load-usage.ts";
import type { Note } from "@zambil/core/note";

const root = "/work/repos/example__config";
const clock = new Date("2026-12-11T08:30:00.000Z");

interface NoteNamedOptions {
  path: string;
}

function noteNamed(name: string, options: NoteNamedOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

function repoOf(notes: Note[]): Pick<ConfigurationRepo, "root" | "names"> {
  return { root, names: indexNames(notes).names };
}

const deploy = noteNamed("deploy", { path: "ops/deploy.md" });

describe("loadUsage edges", () => {
  test("an Obsidian wikilink target finds the note and keeps the note's own name", () => {
    const entry = loadUsage(repoOf([deploy]), {
      target: "[[ops/deploy.md#Steps|deploy it]]",
      now: clock,
    });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("a target with a .md suffix finds the note", () => {
    const entry = loadUsage(repoOf([deploy]), { target: "deploy.md", now: clock });
    expect(entry?.note).toBe("deploy");
  });

  test("an empty target finds no note and gives undefined", () => {
    expect(loadUsage(repoOf([deploy]), { target: "", now: clock })).toBeUndefined();
  });

  test("a repo with no notes gives undefined for any target", () => {
    expect(loadUsage(repoOf([]), { target: "deploy", now: clock })).toBeUndefined();
  });
});
