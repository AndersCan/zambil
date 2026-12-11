import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { indexNames } from "@zambil/core/index-names";
import { loadUsage } from "./load-usage.ts";
import type { Note } from "@zambil/core/note";

const root = "/work/repos/example__config";
const clock = new Date("2026-12-11T08:30:00.000Z");

interface NoteNamedOptions {
  path: string;
  aliases?: string[];
}

function noteNamed(name: string, options: NoteNamedOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: options.aliases ?? [],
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

const deploy = noteNamed("deploy", { path: "ops/deploy.md", aliases: ["release"] });
const rollback = noteNamed("rollback", { path: "ops/rollback.md" });

describe("loadUsage", () => {
  test("a target that holds a folder finds the note by its name: ops/deploy", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "ops/deploy", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("a target that holds a heading finds the note: deploy#Steps", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "deploy#Steps", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("a target that holds a block finds the note: deploy#^intro", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "deploy#^intro", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("only the target counts, not the notes it embeds: a target of deploy gives one entry for deploy", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "deploy", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("an alias finds the note and the entry names the note's filename: release", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "release", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("another letter case of a filename finds the note: DEPLOY", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "DEPLOY", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("another letter case of an alias finds the note: RELEASE", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "RELEASE", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "deploy",
      reason: "load",
    });
  });

  test("a found note gives exactly at, repo, note and reason load, with no hook key", () => {
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "rollback", now: clock });
    expect(entry).toStrictEqual({
      at: "2026-12-11T08:30:00.000Z",
      repo: root,
      note: "rollback",
      reason: "load",
    });
  });

  test("at is the given clock as an ISO time, not a time taken from elsewhere", () => {
    const later = new Date("2027-03-04T05:06:07.890Z");
    const entry = loadUsage(repoOf([deploy, rollback]), { target: "rollback", now: later });
    expect(entry).toStrictEqual({
      at: "2027-03-04T05:06:07.890Z",
      repo: root,
      note: "rollback",
      reason: "load",
    });
  });

  test("a missing name gives undefined: nowhere", () => {
    const result = loadUsage(repoOf([deploy, rollback]), { target: "nowhere", now: clock });
    expect(result).toStrictEqual(undefined);
  });

  test("an ambiguous name shared by two notes gives undefined: deploy", () => {
    const other = noteNamed("deploy", { path: "infra/deploy.md" });
    const result = loadUsage(repoOf([deploy, other]), { target: "deploy", now: clock });
    expect(result).toStrictEqual(undefined);
  });
});
